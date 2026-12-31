/* RUITOO storefront commerce configuration.
 * Only this file needs to be edited to switch on live payment after the merchant account is ready.
 * Keep all product prices in data/products.json / data/store.js unchanged.
 */
window.RUITOO_CART_CONFIG = {
  currency: "EUR",
  vatRate: 0.20,
  pricesIncludeVat: false,          // current site displays EUR excl. VAT; confirm before launch
  orderEmail: "hello@ruitoosports.eu",
  supportWhatsApp: "",
  freeShippingThresholdEur: 0,     // set once shipping rates are confirmed
  flatShippingEur: 0,              // set once shipping rates are confirmed
  paymentMode: "paypal",           // "manual" | "stripe_link" | "paypal" — online payment switch ON (template)
  paymentTemplateOnly: false,      // switch ON; PayPal buttons render only after paypalClientId is set and Worker /health reports paypalConfigured
  stripePaymentLink: "",           // paste Stripe Payment Link here after KYB
  paypalClientId: "BAA4hy4X7zRD-teqfZmNDtdoPTwYOzjhhvd110rAhCn4qBXAjHaOCc3dT5oNA2kCHzDhohmhW12ClGU_Xo",              // Live PayPal Client ID (switched 2026-12-31)
  paypalApiBase: "https://ruitoo-paypal-verifier.ruitooeu.workers.dev", // server-side order verification Worker
  legalNoticeUrl: "legal/imprint.html",
  privacyUrl: "legal/privacy.html",
  termsUrl: "legal/terms.html",
  shippingPolicyUrl: "legal/shipping.html",
  refundPolicyUrl: "legal/returns.html",
  gpsrUrl: "legal/gpsr.html"
};
