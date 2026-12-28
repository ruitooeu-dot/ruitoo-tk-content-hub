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
 *   PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET
 * Vars (wrangler.toml):
 *   PAYPAL_ENV = "live" | "sandbox"
 *   ALLOWED_ORIGINS = "https://ruitooeu-dot.github.io" (comma-separated)
 * KV binding: ORDERS (for pending orders, idempotency and order archive)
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
  const allowed = (env.ALLOWED_ORIGINS || "https://ruitooeu-dot.github.io")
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
  const cached = await env.ORDERS.get("paypal_token", { type: "json" });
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
  await env.ORDERS.put("paypal_token", JSON.stringify({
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
    vatEur: totals.vatEur, totalEur: totals.totalEur,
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
  await env.ORDERS.put("order:" + pending.orderId, JSON.stringify(record), { expirationTtl: 31536000 });

  return json(request, env, {
    ok: true, orderId: pending.orderId, captureId: capture.id,
    amountEur: Number(amount.value), currency: "EUR",
    payerEmail: record.payerEmail, verifiedBy: "server"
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
        return json(request, env, { ok: true, service: "ruitoo-paypal-verifier" });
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
