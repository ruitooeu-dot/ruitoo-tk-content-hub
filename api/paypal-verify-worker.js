/**
 * RUITOO / KUGOO PayPal server-side order verification (Cloudflare Workers).
 *
 * Why: GitHub Pages is static. Client-side PayPal capture alone can be forged
 * (tampered cart prices, fabricated "COMPLETED" orders). This Worker uses
 * server-side pricing and PayPal Orders API v2 to create and capture orders,
 * then verifies amount, currency, capture status and idempotency before the
 * storefront treats an order as paid.
 *
 * Secrets (set via `wrangler secret put`, NEVER commit):
 *   PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET, RESEND_API_KEY
 * Vars (wrangler.toml):
 *   PAYPAL_ENV = "live" | "sandbox"
 *   ALLOWED_ORIGINS = "https://ruitooeu-dot.github.io" (comma-separated)
 *   ORDER_NOTIFY_TO = "orders@ruitoosports.eu" (comma-separated merchant recipients)
 *   ORDER_FROM = "RUITOO Orders <orders@ruitoosports.eu>" (verified sending domain)
 * KV binding: ORDERS (for pending orders, idempotency and order archive)
 *
 * Merchant order notification is sent only AFTER server-side PayPal capture passes
 * all checks. Mailing is best-effort: a mail API failure never invalidates a paid
 * order, and unconfigured credentials simply skip sending.
 */

// Server-side source of truth for prices (EUR, excl. VAT). Generated from docs/data/products.json.
// Update this table whenever product prices change; never trust prices sent by the browser.
const PRICES_EUR = {
  "t2-master": 549, "m5-pro": 499, "rt6": 499, "kugoo-g2": 549,
  "kugoo-g2-max": 699, "kugoo-g2-master": 899, "kugoo-g2-ultra": 699,
  "kugoo-g3": 699, "kugoo-g3-pro": 1199, "kugoo-g4": 799, "kugoo-g4-max": 1899,
  "t2-max": 549, "m4-max": 499, "m5-pro-seat": 549, "rt6-seat": 499,
  "m6-max": 1049, "t3-max": 649, "t14-black": 949, "t14-gray": 949,
  "t14-orange": 949, "t3-pro": 649, "e20-pro": 849, "x3": 449
};

const VAT_RATE = 0.20;
const PRICES_INCLUDE_VAT = false;
const FLAT_SHIPPING_EUR = 0;
const MAX_LINES = 20;
const MAX_QTY = 20;

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = (env.ALLOWED_ORIGINS || "https://ruitooeu-dot.github.io,https://eu.ruitoosports.eu")
    .split(",").map(s => s.trim()).filter(Boolean);
  const ok = allowed.includes(origin);
  const h = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Vary": "Origin"
  };
  if (ok) {
    h["Access-Control-Allow-Origin"] = origin;
    h["Access-Control-Allow-Methods"] = "POST, GET, OPTIONS";
    h["Access-Control-Allow-Headers"] = "Content-Type";
    h["Access-Control-Max-Age"] = "86400";
  }
  return h;
}

function json(request, env, data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: corsHeaders(request, env) });
}

function apiBase(env) {
  return env.PAYPAL_ENV === "sandbox"
    ? "https://api-m.sandbox.paypal.com"
    : "https://api-m.paypal.com";
}

async function paypalToken(env) {
  const tokenKey = "paypal_token_" + (env.PAYPAL_ENV === "sandbox" ? "sandbox" : "live");
  const cached = await env.ORDERS.get(tokenKey, { type: "json" });
  if (cached && cached.expiresAt > Date.now() + 60000) return cached.access_token;
  const id = env.PAYPAL_CLIENT_ID, secret = env.PAYPAL_CLIENT_SECRET;
  if (!id || !secret) throw new Error("PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET not configured");
  const r = await fetch(apiBase(env) + "/v1/oauth2/token", {
    method: "POST",
    headers: {
      "Authorization": "Basic " + btoa(id + ":" + secret),
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: "grant_type=client_credentials"
  });
  if (!r.ok) throw new Error("PayPal OAuth failed: " + r.status);
  const d = await r.json();
  await env.ORDERS.put(tokenKey, JSON.stringify({
    access_token: d.access_token,
    expiresAt: Date.now() + (Number(d.expires_in) || 3600) * 1000
  }), { expirationTtl: Math.max(60, (Number(d.expires_in) || 3600) - 60) });
  return d.access_token;
}

async function paypalPost(env, path, body, token) {
  const r = await fetch(apiBase(env) + path, {
    method: "POST",
    headers: {
      "Authorization": "Bearer " + token,
      "Content-Type": "application/json",
      "PayPal-Request-Id": crypto.randomUUID()
    },
    body: JSON.stringify(body)
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error("PayPal API " + path + " failed: " + r.status + " " + JSON.stringify(data));
  return data;
}

function toCents(v) { return Math.round(Number(v) * 100); }

function calcTotals(items) {
  if (!Array.isArray(items) || !items.length || items.length > MAX_LINES) {
    throw new Error("Invalid cart line count");
  }
  const lines = items.map(x => {
    const id = String(x.id || "");
    const qty = Number(x.qty);
    if (!(id in PRICES_EUR) || !Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) {
      throw new Error("Invalid SKU or quantity: " + id);
    }
    return { id, qty, unitEur: PRICES_EUR[id], lineEur: PRICES_EUR[id] * qty };
  });
  const subtotal = lines.reduce((s, x) => s + x.lineEur, 0);
  const vat = PRICES_INCLUDE_VAT ? 0 : Math.round(subtotal * VAT_RATE * 100) / 100;
  const total = Math.round((subtotal + vat + FLAT_SHIPPING_EUR) * 100) / 100;
  return { lines, subtotalEur: subtotal, vatEur: vat, totalEur: total };
}

function makeOrderId() {
  const d = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const n = String(Math.floor(1000 + Math.random() * 9000));
  return "RT-" + d + "-" + n;
}

// --- Merchant order notification (server-side, best-effort) ---
const CUSTOMER_FIELDS = ["name", "email", "country", "phone", "address", "city", "zip", "note"];
const FIELD_LIMITS = { name: 120, email: 160, country: 80, phone: 60, address: 240, city: 120, zip: 40, note: 500 };

function cleanCustomer(input) {
  const out = {};
  if (!input || typeof input !== "object") return out;
  for (const key of CUSTOMER_FIELDS) {
    const raw = input[key];
    if (raw === undefined || raw === null) continue;
    const s = String(raw).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, FIELD_LIMITS[key] || 120);
    if (s) out[key] = s;
  }
  return out;
}

function esc(s) {
  return String(s === undefined || s === null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function money(v) { return Number(v || 0).toFixed(2); }

function buildMail(record) {
  const c = record.customer || {};
  const lines = (record.lines || []).map(x =>
    x.qty + " x " + x.id + " @ EUR " + money(x.unitEur) + " = EUR " + money(x.lineEur)
  );
  const text = [
    "NEW PAID ORDER — " + record.orderId,
    "Verified by: " + record.verifiedBy + " (PayPal Orders API v2)",
    "Captured at: " + record.capturedAt,
    "PayPal Order ID: " + record.paypalOrderId,
    "Capture ID: " + record.captureId,
    "Payer email: " + (record.payerEmail || "n/a"),
    "", "ITEMS (server-verified prices)", ...lines,
    "", "Subtotal (excl. VAT): EUR " + money(record.subtotalEur),
    "VAT (20%): EUR " + money(record.vatEur),
    "Shipping: EUR " + money(record.shippingEur || 0),
    "TOTAL PAID: EUR " + money(record.totalEur),
    "", "SHIPPING DETAILS",
    ...CUSTOMER_FIELDS.filter(k => c[k]).map(k => k + ": " + c[k]),
    "", "Do not ship until stock and shipping cost are confirmed."
  ].join("\n");

  const html = [
    "<div style='font-family:system-ui,Arial,sans-serif;max-width:640px;color:#1c1b19'>",
    "<h2 style='margin:0 0 6px'>New paid order — " + esc(record.orderId) + "</h2>",
    "<p style='margin:0 0 14px;color:#5a5752;font-size:13px'>Verified server-side via PayPal Orders API v2 · " + esc(record.capturedAt) + "</p>",
    "<table style='width:100%;border-collapse:collapse;font-size:14px'>",
    "<tr><td style='padding:6px 0;color:#5a5752'>PayPal Order ID</td><td>" + esc(record.paypalOrderId) + "</td></tr>",
    "<tr><td style='padding:6px 0;color:#5a5752'>Capture ID</td><td>" + esc(record.captureId) + "</td></tr>",
    "<tr><td style='padding:6px 0;color:#5a5752'>Payer email</td><td>" + esc(record.payerEmail || "n/a") + "</td></tr>",
    "</table>",
    "<h3 style='margin:18px 0 8px;font-size:14px'>Items (server-verified prices, EUR)</h3>",
    "<table style='width:100%;border-collapse:collapse;font-size:14px'>",
    ...(record.lines || []).map(x => "<tr><td style='padding:6px 0;border-bottom:1px solid #ece8e2'>" + esc(x.qty) + " × " + esc(x.id) + "</td><td style='text-align:right;padding:6px 0;border-bottom:1px solid #ece8e2'>€" + esc(money(x.lineEur)) + "</td></tr>"),
    "<tr><td style='padding:6px 0;color:#5a5752'>Subtotal (excl. VAT)</td><td style='text-align:right'>€" + esc(money(record.subtotalEur)) + "</td></tr>",
    "<tr><td style='padding:6px 0;color:#5a5752'>VAT (20%)</td><td style='text-align:right'>€" + esc(money(record.vatEur)) + "</td></tr>",
    "<tr><td style='padding:6px 0;color:#5a5752'>Shipping</td><td style='text-align:right'>€" + esc(money(record.shippingEur || 0)) + "</td></tr>",
    "<tr><td style='padding:10px 0;font-weight:700;font-size:16px'>TOTAL PAID</td><td style='text-align:right;font-weight:700;font-size:16px'>€" + esc(money(record.totalEur)) + "</td></tr>",
    "</table>",
    "<h3 style='margin:18px 0 8px;font-size:14px'>Shipping details</h3>",
    "<table style='width:100%;border-collapse:collapse;font-size:14px'>",
    ...CUSTOMER_FIELDS.filter(k => c[k]).map(k => "<tr><td style='padding:4px 0;color:#5a5752;text-transform:capitalize'>" + esc(k) + "</td><td style='padding:4px 0'>" + esc(c[k]) + "</td></tr>"),
    "</table>",
    "<p style='margin:18px 0 0;font-size:12px;color:#7a766f'>Server-verified order. Shipping details are also stored in PayPal transaction records.</p>",
    "</div>"
  ].join("");

  return {
    subject: "PAID ORDER " + record.orderId + " — EUR " + money(record.totalEur) + " — RUITOO",
    html, text
  };
}

async function sendOrderNotification(env, record) {
  const key = env.RESEND_API_KEY;
  const to = String(env.ORDER_NOTIFY_TO || "").split(",").map(s => s.trim()).filter(Boolean);
  if (!key || !to.length) return { sent: false, reason: "not_configured" };
  const from = String(env.ORDER_FROM || "RUITOO Orders <orders@ruitoosports.eu>").trim();
  const mail = buildMail(record);
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Authorization": "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({
        from, to, subject: mail.subject, html: mail.html, text: mail.text,
        reply_to: record.payerEmail || undefined
      })
    });
    if (!r.ok) {
      const err = await r.text().catch(() => "");
      return { sent: false, reason: "mail_api_" + r.status, detail: err.slice(0, 300) };
    }
    const d = await r.json().catch(() => ({}));
    return { sent: true, id: d.id || "" };
  } catch (e) {
    return { sent: false, reason: "mail_error", detail: String(e && e.message || e).slice(0, 300) };
  }
}

async function createOrder(request, env) {
  let body;
  try { body = await request.json(); } catch (e) {
    return json(request, env, { ok: false, error: "Invalid JSON" }, 400);
  }
  let totals;
  try { totals = calcTotals(body.items); } catch (e) {
    return json(request, env, { ok: false, error: String(e.message || e) }, 400);
  }
  const orderId = makeOrderId();
  const token = await paypalToken(env);
  const pp = await paypalPost(env, "/v2/checkout/orders", {
    intent: "CAPTURE",
    purchase_units: [{
      reference_id: orderId,
      custom_id: orderId,
      description: "RUITOO / KUGOO order " + orderId,
      amount: {
        currency_code: "EUR",
        value: totals.totalEur.toFixed(2),
        breakdown: {
          item_total: { currency_code: "EUR", value: totals.subtotalEur.toFixed(2) },
          tax_total: { currency_code: "EUR", value: totals.vatEur.toFixed(2) },
          shipping: { currency_code: "EUR", value: FLAT_SHIPPING_EUR.toFixed(2) }
        }
      }
    }],
    application_context: { shipping_preference: "NO_SHIPPING", user_action: "PAY_NOW" }
  }, token);

  await env.ORDERS.put("pending:" + pp.id, JSON.stringify({
    orderId, lines: totals.lines, subtotalEur: totals.subtotalEur,
    vatEur: totals.vatEur, shippingEur: FLAT_SHIPPING_EUR, totalEur: totals.totalEur,
    customer: cleanCustomer(body.customer),
    currency: "EUR", createdAt: new Date().toISOString()
  }), { expirationTtl: 7200 });

  return json(request, env, {
    orderID: pp.id, orderId, totalEur: totals.totalEur, currency: "EUR"
  });
}

async function captureOrder(request, env) {
  const body = await request.json();
  const ppOrderId = String(body.orderID || "").trim();
  if (!ppOrderId || ppOrderId.length > 100) {
    return json(request, env, { ok: false, error: "Missing orderID" }, 400);
  }
  if (await env.ORDERS.get("captured:" + ppOrderId)) {
    return json(request, env, { ok: false, error: "Order already captured" }, 409);
  }
  const pending = await env.ORDERS.get("pending:" + ppOrderId, { type: "json" });
  if (!pending) {
    return json(request, env, { ok: false, error: "Unknown or expired order" }, 404);
  }
  const token = await paypalToken(env);
  const r = await fetch(apiBase(env) + "/v2/checkout/orders/" + encodeURIComponent(ppOrderId) + "/capture", {
    method: "POST",
    headers: {
      "Authorization": "Bearer " + token,
      "Content-Type": "application/json",
      "PayPal-Request-Id": crypto.randomUUID()
    },
    body: "{}"
  });
  const cap = await r.json().catch(() => ({}));
  if (!r.ok || cap.status !== "COMPLETED") {
    return json(request, env, { ok: false, error: "PayPal capture not completed", status: cap.status }, 402);
  }
  const pu = (cap.purchase_units || [])[0] || {};
  const capture = ((pu.payments || {}).captures || [])[0] || {};
  if (capture.status !== "COMPLETED" || !capture.id) {
    return json(request, env, { ok: false, error: "Capture record invalid" }, 402);
  }
  const amount = capture.amount || {};
  if (amount.currency_code !== "EUR" || toCents(amount.value) !== toCents(pending.totalEur)) {
    return json(request, env, { ok: false, error: "Amount or currency mismatch" }, 400);
  }
  if ((pu.custom_id || "") !== pending.orderId) {
    return json(request, env, { ok: false, error: "Order reference mismatch" }, 400);
  }

  const record = {
    ...pending,
    paypalOrderId: ppOrderId,
    captureId: capture.id,
    payerEmail: (cap.payer && cap.payer.email_address) || "",
    capturedAt: new Date().toISOString(),
    verifiedBy: "server"
  };
  // Idempotency marker first; KV put is atomic per key.
  await env.ORDERS.put("captured:" + ppOrderId, "1", { expirationTtl: 31536000 });
  // Best-effort merchant notification; never fail a paid order because of mail delivery.
  const mailResult = await sendOrderNotification(env, record);
  record.mailStatus = mailResult.sent ? "sent" : (mailResult.reason || "failed");
  if (mailResult.id) record.mailId = mailResult.id;
  await env.ORDERS.put("order:" + pending.orderId, JSON.stringify(record), { expirationTtl: 31536000 });

  return json(request, env, {
    ok: true, orderId: pending.orderId, captureId: capture.id,
    amountEur: Number(amount.value), currency: "EUR",
    payerEmail: record.payerEmail, verifiedBy: "server",
    mailSent: mailResult.sent
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }
    try {
      if (url.pathname === "/health" && request.method === "GET") {
        return json(request, env, {
          ok: true, service: "ruitoo-paypal-verifier",
          orderMail: (env.RESEND_API_KEY && env.ORDER_NOTIFY_TO) ? "configured" : "not_configured",
          paypalConfigured: !!(env.PAYPAL_CLIENT_ID && env.PAYPAL_CLIENT_SECRET)
        });
      }
      if (url.pathname === "/api/paypal/orders" && request.method === "POST") {
        return await createOrder(request, env);
      }
      if (url.pathname === "/api/paypal/capture" && request.method === "POST") {
        return await captureOrder(request, env);
      }
      return json(request, env, { ok: false, error: "Not found" }, 404);
    } catch (e) {
      return json(request, env, { ok: false, error: String(e && e.message || e) }, 500);
    }
  }
};
