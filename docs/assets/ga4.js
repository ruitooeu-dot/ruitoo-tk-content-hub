/* RUITOO consent-gated GA4 loader (zero-cost, no third-party CMP) */
window.RUITOO_GA4_ID = 'G-RBXBGG59WW';
(function () {
  var ID = window.RUITOO_GA4_ID;
  var STORAGE_KEY = 'ruitooCookieConsent';
  var CONSENT_VERSION = 1;
  var CONSENT_LIFETIME = 183 * 24 * 60 * 60 * 1000;
  var analyticsLoaded = false;
  var allowed = false;

  if (!ID || ID.indexOf('XXXX') !== -1) return;

  function readPreference() {
    try {
      var parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (!parsed || parsed.version !== CONSENT_VERSION || typeof parsed.decidedAt !== 'number') return null;
      if (Date.now() - parsed.decidedAt > CONSENT_LIFETIME) {
        localStorage.removeItem(STORAGE_KEY);
        return null;
      }
      return { analytics: parsed.analytics === true, decidedAt: parsed.decidedAt };
    } catch (_) {
      return null;
    }
  }

  function writePreference(value) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        version: CONSENT_VERSION,
        analytics: value === true,
        decidedAt: Date.now()
      }));
    } catch (_) {}
  }

  function clearAnalyticsCookies() {
    var hostname = window.location.hostname;
    document.cookie.split(';').forEach(function (entry) {
      var name = entry.split('=')[0].trim();
      if (name !== '_ga' && name.indexOf('_ga_') !== 0) return;
      var expires = 'Thu, 01 Jan 1970 00:00:00 GMT';
      document.cookie = name + '=; Path=/; Expires=' + expires + '; SameSite=Lax';
      document.cookie = name + '=; Path=/; Domain=' + hostname + '; Expires=' + expires + '; SameSite=Lax';
      document.cookie = name + '=; Path=/; Domain=.' + hostname + '; Expires=' + expires + '; SameSite=Lax';
    });
  }

  /* Guard defined before consent so pre-consent events (e.g. generate_lead) never enter dataLayer */
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () {
    if (!allowed) return;
    window.dataLayer.push(arguments);
  };

  function loadAnalytics() {
    if (analyticsLoaded || !allowed) return;
    analyticsLoaded = true;
    window.gtag('consent', 'default', {
      analytics_storage: 'granted',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied'
    });
    window.gtag('js', new Date());
    window.gtag('config', ID, {
      allow_google_signals: false,
      cookie_expires: CONSENT_LIFETIME / 1000,
      cookie_update: false
    });
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(ID);
    s.dataset.consentService = 'google-analytics';
    document.head.appendChild(s);
  }

  function applyChoice(value) {
    allowed = value === true;
    window.ruitooAnalyticsAllowed = allowed;
    window['ga-disable-' + ID] = !allowed;
    if (allowed) {
      loadAnalytics();
    } else {
      clearAnalyticsCookies();
      window.dataLayer.length = 0;
    }
    document.dispatchEvent(new CustomEvent('ruitoo:consentchange', { detail: { analytics: allowed } }));
  }

  var saved = readPreference();
  allowed = Boolean(saved && saved.analytics);
  window.ruitooAnalyticsAllowed = allowed;
  window['ga-disable-' + ID] = !allowed;
  if (allowed) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', loadAnalytics, { once: true });
    } else {
      loadAnalytics();
    }
  } else {
    clearAnalyticsCookies();
    window.dataLayer.length = 0;
  }

  function injectBanner() {
    if (document.getElementById('ruitoo-cookie-banner')) return;

    var style = document.createElement('style');
    style.textContent = [
      '#ruitoo-cookie-banner{position:fixed;left:16px;right:16px;bottom:16px;z-index:2147483000;',
      'max-width:460px;margin:0 auto;background:#16181c;color:#f5f6f8;border:1px solid rgba(255,255,255,.14);',
      'border-radius:14px;padding:18px 20px;box-shadow:0 18px 48px rgba(0,0,0,.28);',
      'font:14px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif}',
      '#ruitoo-cookie-banner[hidden]{display:none!important}',
      '#ruitoo-cookie-banner strong{display:block;font-size:15px;margin-bottom:6px}',
      '#ruitoo-cookie-banner p{margin:0 0 14px;color:#c4c8d0;font-size:13px}',
      '#ruitoo-cookie-banner .rcb-actions{display:flex;flex-wrap:wrap;gap:8px}',
      '#ruitoo-cookie-banner button{font:inherit;font-size:13px;font-weight:600;cursor:pointer;',
      'border-radius:8px;padding:9px 14px;border:1px solid rgba(255,255,255,.2);background:transparent;color:#f5f6f8}',
      '#ruitoo-cookie-banner button.rcb-accept{background:#ff6b1a;border-color:#ff6b1a;color:#111214}',
      '#ruitoo-cookie-banner button:focus-visible{outline:2px solid #ff6b1a;outline-offset:2px}',
      '#ruitoo-cookie-settings-btn{position:fixed;right:14px;bottom:14px;z-index:2147482999;',
      'font:600 12px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;',
      'cursor:pointer;padding:8px 11px;border-radius:8px;border:1px solid rgba(255,255,255,.18);',
      'background:#16181c;color:#c4c8d0;box-shadow:0 6px 20px rgba(0,0,0,.2)}',
      '#ruitoo-cookie-settings-btn[hidden]{display:none!important}'
    ].join('');
    document.head.appendChild(style);

    var banner = document.createElement('div');
    banner.id = 'ruitoo-cookie-banner';
    banner.setAttribute('role', 'dialog');
    banner.setAttribute('aria-modal', 'false');
    banner.setAttribute('aria-labelledby', 'ruitoo-cookie-title');
    banner.innerHTML = '<strong id="ruitoo-cookie-title">Cookie preferences</strong>' +
      '<p>We use optional analytics cookies to understand how this site is used. No analytics are loaded unless you accept. ' +
      'You can change your choice at any time.</p>' +
      '<div class="rcb-actions">' +
      '<button type="button" id="ruitoo-cookie-accept" class="rcb-accept">Accept analytics</button>' +
      '<button type="button" id="ruitoo-cookie-reject">Reject</button>' +
      '</div>';
    document.body.appendChild(banner);

    var reopen = document.createElement('button');
    reopen.type = 'button';
    reopen.id = 'ruitoo-cookie-settings-btn';
    reopen.textContent = 'Cookie settings';
    document.body.appendChild(reopen);

    var accept = document.getElementById('ruitoo-cookie-accept');
    var reject = document.getElementById('ruitoo-cookie-reject');

    function choose(value) {
      writePreference(value);
      applyChoice(value);
      banner.hidden = true;
      reopen.hidden = false;
    }

    accept.addEventListener('click', function () { choose(true); });
    reject.addEventListener('click', function () { choose(false); });
    reopen.addEventListener('click', function () {
      banner.hidden = false;
      reopen.hidden = true;
      accept.focus();
    });

    if (saved) {
      banner.hidden = true;
      reopen.hidden = false;
    }
  }

  function init() {
    if (!document.body) {
      document.addEventListener('DOMContentLoaded', init, { once: true });
      return;
    }
    injectBanner();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
