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
  paymentMode: "manual",           // "manual" | "stripe_link" | "paypal"
  stripePaymentLink: "",           // paste Stripe Payment Link here after KYB
  paypalClientId: "",              // paste PayPal Client ID here after KYB
  legalNoticeUrl: "",              // set when Imprint/GPSR page is published
  privacyUrl: "",                  // set when Privacy Policy page is published
  termsUrl: "",                    // set when Terms page is published
  shippingPolicyUrl: "",
  refundPolicyUrl: ""
};
