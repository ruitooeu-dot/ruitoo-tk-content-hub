/* RUITOO cart + add-to-cart injector (zero external dependencies, 0 cost). */
(function () {
  var ROOT = (function () {
    var me = document.currentScript || document.querySelector('script[src*="assets/cart.js"]');
    if (me && me.src) return me.src.replace(/\/assets\/cart\.js(\?.*)?$/, "/");
    return location.pathname.indexOf("/ruitoo-tk-content-hub/") === 0 ? "/ruitoo-tk-content-hub/" : "/";
  })();
  var KEY = "ruitoo_cart_v1";
  var cfg = window.RUITOO_CART_CONFIG || {};

  function loadScript(src, cb) {
    var s = document.createElement("script");
    s.src = src;
    s.onload = cb;
    document.head.appendChild(s);
  }

  function withStore(cb) {
    if (window.STORE && window.STORE.products) return cb(window.STORE);
    loadScript(ROOT + "data/store.js", function () {
      cb(window.STORE || { products: [] });
    });
  }

  function readCart() {
    try {
      var v = JSON.parse(localStorage.getItem(KEY) || "[]");
      return Array.isArray(v) ? v : [];
    } catch (e) { return []; }
  }
  function saveCart(items) {
    try { localStorage.setItem(KEY, JSON.stringify(items)); } catch (e) {}
    renderBadge();
    renderDrawer();
  }
  function findProduct(id) {
    var found = null;
    withStore(function (S) {
      found = (S.products || []).filter(function (p) { return p.id === id; })[0] || null;
    });
    return found;
  }

  function add(id, qty) {
    withStore(function (S) {
      var p = (S.products || []).filter(function (x) { return x.id === id; })[0];
      if (!p || !p.price) return;
      var items = readCart();
      var line = items.filter(function (x) { return x.id === id; })[0];
      if (line) line.qty += qty || 1;
      else items.push({
        id: p.id, model: p.model, brand: p.brand,
        priceEur: p.price.eur, priceEstimated: !!p.price.estimated,
        image: (S.assetsPrefix || "") + p.image,
        detailPage: (S.detailPrefix || "") + p.detailPage,
        qty: qty || 1
      });
      saveCart(items);
      try {
        if (typeof gtag === "function") {
          gtag("event", "add_to_cart", {
            currency: "EUR", value: p.price.eur * (qty || 1),
            items: [{ item_id: p.id, item_name: p.model, quantity: qty || 1, price: p.price.eur }]
          });
        }
      } catch (e) {}
      openDrawer();
    });
  }

  function setQty(id, qty) {
    var items = readCart();
    items = items.map(function (x) { if (x.id === id) x.qty = qty; return x; })
      .filter(function (x) { return x.qty > 0; });
    saveCart(items);
  }
  function subtotal() {
    return readCart().reduce(function (s, x) { return s + (Number(x.priceEur) || 0) * x.qty; }, 0);
  }
  function money(n) {
    var v = Number(n); if (!isFinite(v)) v = 0;
    var neg = v < 0; v = Math.abs(v);
    var parts = v.toFixed(2).split(".");
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return (neg ? "-€" : "€") + parts.join(".");
  }
  function priceMeta(x) {
    var S = window.STORE, p = null;
    if (S && S.products) {
      for (var i = 0; i < S.products.length; i++) { if (S.products[i].id === x.id) { p = S.products[i]; break; } }
    }
    var pr = p && p.price ? p.price : null;
    var usd = pr && pr.usd != null ? pr.usd : null;
    var est = (pr && pr.estimated) || x.priceEstimated;
    var parts = [];
    if (x.qty > 1) parts.push(money(x.priceEur) + " each");
    if (usd != null) parts.push((est ? "<span class='rc-est'>EST.</span>" : "") + "~$" + usd);
    parts.push("excl. VAT");
    return "<div class='rc-item-meta'>" + parts.join(" · ") + "</div>";
  }

  function injectUI() {
    if (document.getElementById("ruitooCartFab")) return;
    var css = document.createElement("style");
    css.textContent = [
      ".rc-fab{position:fixed;right:18px;bottom:18px;z-index:9998;background:#111;color:#fff;border:0;border-radius:40px;padding:12px 18px;font:700 13px/1 system-ui,sans-serif;cursor:pointer;box-shadow:0 6px 24px rgba(0,0,0,.28)}",
      ".rc-fab .rc-badge{display:inline-block;background:#e86a17;border-radius:20px;padding:2px 7px;margin-left:8px;font-size:11px}",
      ".rc-mask{position:fixed;inset:0;background:rgba(0,0,0,.42);z-index:9999;display:none}",
      ".rc-mask.open{display:block}",
      ".rc-drawer{position:fixed;top:0;right:0;bottom:0;width:min(420px,100vw);background:#fff;z-index:10000;transform:translateX(100%);transition:transform .22s ease;display:flex;flex-direction:column;font:14px/1.5 system-ui,sans-serif;color:#161616}",
      ".rc-drawer.open{transform:translateX(0)}",
      ".rc-head{padding:18px 20px;border-bottom:1px solid #e8e5e0;display:flex;justify-content:space-between;align-items:center;font-weight:800;font-size:16px}",
      ".rc-close{border:0;background:none;font-size:22px;cursor:pointer;line-height:1}",
      ".rc-body{flex:1;overflow:auto;padding:16px 20px}",
      ".rc-item{display:flex;gap:12px;padding:12px 0;border-bottom:1px solid #f0ede8}",
      ".rc-item img{width:64px;height:64px;object-fit:cover;border-radius:4px;background:#f6f4f0}",
      ".rc-item-info{flex:1}.rc-item-name{font-weight:700}.rc-item-price{color:#e86a17;font-weight:700;margin-top:4px}",
      ".rc-item-meta{font-size:11px;color:#73706b;font-weight:500;margin-top:2px;line-height:1.45}",
      ".rc-est{display:inline-block;font-size:9px;font-weight:700;color:#73706b;border:1px solid #d8d4ce;border-radius:2px;padding:0 4px;letter-spacing:.4px;margin-right:4px}",
      ".rc-qty{display:flex;align-items:center;gap:8px;margin-top:8px}.rc-qty button{width:24px;height:24px;border:1px solid #d8d4ce;background:#fff;cursor:pointer;border-radius:3px}",
      ".rc-foot{padding:16px 20px;border-top:1px solid #e8e5e0}",
      ".rc-total{display:flex;justify-content:space-between;font-weight:800;font-size:16px;margin-bottom:4px}",
      ".rc-note{font-size:11px;color:#73706b;margin-bottom:12px}",
      ".rc-btn{display:block;width:100%;text-align:center;background:#e86a17;color:#fff;text-decoration:none;padding:12px;border:0;border-radius:3px;font-weight:800;cursor:pointer}",
      ".rc-empty{color:#73706b;text-align:center;padding:36px 0}",
      ".rc-add{background:#e86a17;color:#fff;border:0;border-radius:3px;padding:9px 14px;font:700 12px/1 system-ui,sans-serif;cursor:pointer}",
      ".rc-legal{display:flex;flex-wrap:wrap;gap:12px;padding:12px 0 0;margin-top:12px;border-top:1px solid #2b2e33;font-size:11px}",
      ".rc-legal a{color:inherit;text-decoration:underline;opacity:.85}"
    ].join("");
    document.head.appendChild(css);

    var fab = document.createElement("button");
    fab.id = "ruitooCartFab";
    fab.className = "rc-fab";
    fab.innerHTML = "Cart <span class='rc-badge' id='ruitooCartBadge'>0</span>";
    fab.addEventListener("click", openDrawer);
    document.body.appendChild(fab);

    var mask = document.createElement("div");
    mask.id = "ruitooCartMask";
    mask.className = "rc-mask";
    mask.addEventListener("click", closeDrawer);
    document.body.appendChild(mask);

    var drawer = document.createElement("aside");
    drawer.id = "ruitooCartDrawer";
    drawer.className = "rc-drawer";
    drawer.innerHTML = "<div class='rc-head'>Your cart<button class='rc-close' id='ruitooCartClose' aria-label='Close'>×</button></div>" +
      "<div class='rc-body' id='ruitooCartBody'></div>" +
      "<div class='rc-foot'><div class='rc-total'><span>Subtotal</span><span id='ruitooCartTotal'>€0.00</span></div>" +
      "<div class='rc-note'>Excl. VAT &amp; shipping. Prices indicative until order confirmation.</div>" +
      "<a class='rc-btn' href='" + ROOT + "checkout.html'>Proceed to checkout</a></div>";
    document.body.appendChild(drawer);
    document.getElementById("ruitooCartClose").addEventListener("click", closeDrawer);
    renderBadge();
    renderDrawer();
  }

  function openDrawer() {
    document.getElementById("ruitooCartMask").classList.add("open");
    document.getElementById("ruitooCartDrawer").classList.add("open");
  }
  function closeDrawer() {
    document.getElementById("ruitooCartMask").classList.remove("open");
    document.getElementById("ruitooCartDrawer").classList.remove("open");
  }
  function renderBadge() {
    var b = document.getElementById("ruitooCartBadge");
    if (b) b.textContent = String(readCart().reduce(function (s, x) { return s + x.qty; }, 0));
  }
  function renderDrawer() {
    var body = document.getElementById("ruitooCartBody");
    if (!body) return;
    var items = readCart();
    if (!items.length) {
      body.innerHTML = "<div class='rc-empty'>Your cart is empty.</div>";
    } else {
      body.innerHTML = items.map(function (x) {
        return "<div class='rc-item'><img src='" + x.image + "' alt='" + x.model + "'>" +
          "<div class='rc-item-info'><div class='rc-item-name'>" + x.model + "</div>" +
          "<div class='rc-item-price'>" + money(x.priceEur * x.qty) + "</div>" +
          priceMeta(x) +
          "<div class='rc-qty'><button data-dec='" + x.id + "'>−</button><span>" + x.qty + "</span><button data-inc='" + x.id + "'>+</button></div></div></div>";
      }).join("");
      Array.prototype.forEach.call(body.querySelectorAll("[data-inc]"), function (b) {
        b.addEventListener("click", function () { setQty(b.getAttribute("data-inc"), (findQty(b.getAttribute("data-inc")) || 0) + 1); });
      });
      Array.prototype.forEach.call(body.querySelectorAll("[data-dec]"), function (b) {
        b.addEventListener("click", function () { setQty(b.getAttribute("data-dec"), (findQty(b.getAttribute("data-dec")) || 0) - 1); });
      });
    }
    var t = document.getElementById("ruitooCartTotal");
    if (t) t.textContent = money(subtotal());
  }
  function findQty(id) {
    var l = readCart().filter(function (x) { return x.id === id; })[0];
    return l ? l.qty : 0;
  }

  function injectAddButtons(S) {
    var products = S.products || [];
    // Home / collection product cards: match h3 text to model
    Array.prototype.forEach.call(document.querySelectorAll(".prod-cta"), function (box) {
      if (box.querySelector("[data-rc-add]")) return;
      var card = box.closest(".prod") || box.parentElement;
      var h3 = card && card.querySelector("h3");
      if (!h3) return;
      var model = h3.textContent.trim();
      var p = products.filter(function (x) { return x.model === model && x.price; })[0];
      if (!p) return;
      var btn = document.createElement("button");
      btn.className = "btn sm rc-add";
      btn.setAttribute("data-rc-add", p.id);
      btn.textContent = "Add to cart";
      btn.addEventListener("click", function () { add(p.id, 1); });
      box.appendChild(btn);
    });
    // Detail pages: match h1 text to model
    var h1 = document.querySelector("h1");
    var cta = document.querySelector(".pd-cta");
    if (h1 && cta && !cta.querySelector("[data-rc-add]")) {
      var dm = h1.textContent.trim();
      var dp = products.filter(function (x) { return x.price && (x.model === dm || x.model === dm.replace(/^KUGOO\s+/i, "")); })[0];
      if (dp) {
        var b = document.createElement("button");
        b.className = "btn rc-add";
        b.setAttribute("data-rc-add", dp.id);
        b.textContent = "Add to cart — " + money(dp.price.eur);
        b.addEventListener("click", function () { add(dp.id, 1); });
        cta.insertBefore(b, cta.firstChild);
      }
    }
  }

  window.RUITOO_CART = {
    config: cfg, read: readCart, add: add, setQty: setQty,
    subtotal: subtotal, money: money, withStore: withStore
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
  function boot() {
    injectUI();
    withStore(function (S) { injectAddButtons(S); renderDrawer(); });
  }
})();
