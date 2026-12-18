window.RUITOO_GA4_ID = 'G-RBXBGG59WW';
(function (id) {
  if (!id || id.indexOf('XXXX') !== -1) return;
  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  window.gtag = gtag;
  gtag('js', new Date());
  gtag('config', id);
  var s = document.createElement('script');
  s.async = true;
  s.src = 'https://www.googletagmanager.com/gtag/js?id=' + id;
  document.head.insertBefore(s, document.head.firstChild);
})(window.RUITOO_GA4_ID);
