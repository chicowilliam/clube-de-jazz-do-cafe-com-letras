/* Telemetria opcional. Somente categorias fixas atravessam a camada de eventos. */
(function () {
  'use strict';

  const config = document.currentScript.dataset;
  const direct = config.provider === 'ga4';
  const tagId = config.tagId;
  const preferenceKey = 'clube-analytics-consent';
  const beaconUrl = 'https://static.cloudflareinsights.com/beacon.min.js';
  const optOutKey = 'ga-disable-' + tagId;
  const tagOrigin = 'https://www.googletagmanager.com';
  const forms = new Set(['newsletter', 'festival', 'eventos', 'escola']);
  const socials = new Map([
    ['instagram.com', 'instagram'], ['facebook.com', 'facebook'],
    ['youtube.com', 'youtube'], ['youtu.be', 'youtube'],
  ]);
  const aiDomains = new Map([
    ['chatgpt.com', 'chatgpt'], ['chat.openai.com', 'chatgpt'],
    ['perplexity.ai', 'perplexity'], ['copilot.microsoft.com', 'copilot'],
    ['gemini.google.com', 'gemini'], ['claude.ai', 'claude'],
  ]);

  function pageContext() {
    const landing = new URL(location.href);
    const measured = new URL(config.page, landing.origin);
    const source = landing.searchParams.get('utm_source')?.toLowerCase();
    const taggedAI = aiDomains.get(source);
    if (taggedAI) {
      measured.searchParams.set('utm_source', source);
      const medium = landing.searchParams.get('utm_medium');
      if (medium === 'referral' || medium === 'organic') measured.searchParams.set('utm_medium', medium);
    }

    const referrer = document.referrer ? new URL(document.referrer) : null;
    const host = referrer?.hostname.replace(/^www\./, '');
    const external = /^https?:$/.test(referrer?.protocol || '') && host !== landing.hostname.replace(/^www\./, '');
    const aiSource = taggedAI || (external ? aiDomains.get(host) : undefined);
    return {
      page_location: measured.href,
      page_referrer: external ? referrer.origin + '/' : '',
      page_title: 'Clube de Jazz do Café com Letras',
      ...(aiSource && { ai_source: aiSource }),
    };
  }
  const denied = { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' };
  const granted = { ...denied, analytics_storage: 'granted' };
  let consent = false;
  let initialized = false;
  let layer;
  let beacon;
  let pendingBeacon;

  function gtag() {
    layer.push(arguments);
  }

  function emit(name, parameters = {}) {
    if (!consent || !tagId) return;
    if (direct) gtag('event', name, parameters);
    else layer.push({ event: 'clube_' + name, ...parameters });
  }

  async function loadBeacon() {
    if (!config.cloudflare || beacon || pendingBeacon || document.querySelector('script[data-cf-beacon]')) return;
    const request = new AbortController();
    pendingBeacon = request;
    try {
      const response = await fetch('/api/analytics', { signal: request.signal });
      if (!response.ok || response.status === 204) return;
      const { token } = await response.json();
      if (!consent || request.signal.aborted || typeof token !== 'string' || !/^[\w-]+$/.test(token)) return;
      if (document.querySelector('script[data-cf-beacon]')) return;
      beacon = document.createElement('script');
      beacon.type = 'module';
      beacon.referrerPolicy = 'no-referrer';
      beacon.src = beaconUrl;
      beacon.dataset.cfBeacon = JSON.stringify({ token });
      document.head.appendChild(beacon);
    } catch {
      // Métricas opcionais não interferem na navegação.
    } finally {
      if (pendingBeacon === request) pendingBeacon = null;
    }
  }

  function setConsent(value) {
    if (typeof value !== 'boolean') return;
    const allowed = value && navigator.globalPrivacyControl !== true;
    if (allowed === consent) return;
    consent = allowed;
    if (direct) window[optOutKey] = !allowed;
    if (!allowed) {
      pendingBeacon?.abort();
      pendingBeacon = null;
      if (initialized) gtag('consent', 'update', denied);
      // Encerra o beacon com o documento, inclusive seus listeners internos.
      if (beacon) location.reload();
      return;
    }
    loadBeacon();
    if (!tagId) return;
    if (initialized) {
      gtag('consent', 'update', granted);
      return;
    }

    initialized = true;
    layer = window.dataLayer = window.dataLayer || [];
    gtag('consent', 'default', denied);
    gtag('consent', 'update', granted);
    const page = pageContext();
    const options = { ...page, send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false };
    if (direct) {
      gtag('js', new Date());
      gtag('config', tagId, options);
    } else {
      layer.push(page);
      layer.push({ event: 'gtm.js', 'gtm.start': Date.now() });
    }
    emit('page_view', page);

    const script = document.createElement('script');
    script.async = true;
    script.referrerPolicy = 'no-referrer';
    script.src = tagOrigin + (direct ? '/gtag/js?id=' : '/gtm.js?id=') + encodeURIComponent(tagId);
    document.head.appendChild(script);
  }

  function readPreference() {
    try { return localStorage.getItem(preferenceKey); } catch { return null; }
  }

  function initPreferences() {
    const panel = document.querySelector('[data-analytics-preferences]');
    if (!panel) return;
    const allow = panel.querySelector('[data-analytics-choice="allow"]');
    const deny = panel.querySelector('[data-analytics-choice="deny"]');
    const status = panel.querySelector('[data-analytics-status]');

    function apply(preference) {
      const gpc = navigator.globalPrivacyControl === true;
      const allowed = !gpc && preference === 'allow';
      allow.disabled = gpc;
      status.textContent = gpc ? 'Métricas bloqueadas pelo Global Privacy Control.' :
        allowed ? 'Métricas permitidas.' : 'Métricas desativadas.';
      window.clubeAnalytics.setConsent(allowed);
    }

    function choose(preference) {
      try { localStorage.setItem(preferenceKey, preference); } catch {
        // O aceite continua válido apenas nesta página.
      }
      apply(preference);
    }

    allow.addEventListener('click', () => choose('allow'));
    deny.addEventListener('click', () => choose('deny'));
    window.addEventListener('storage', (event) => {
      if (event.key === preferenceKey || event.key === null) apply(readPreference());
    });
    window.addEventListener('pageshow', (event) => {
      if (event.persisted) apply(readPreference());
    });
    panel.hidden = false;
    apply(readPreference());
  }

  function trackClick(event) {
    if (!consent || (event.type === 'auxclick' && event.button !== 1)) return;
    const link = event.target.closest?.('a[href]');
    if (!link) return;
    if (link.dataset.analytics === 'ticket') {
      emit('ticket_click');
      return;
    }
    const url = new URL(link.href, location.origin);
    const host = url.hostname.replace(/^www\./, '');
    if (url.protocol === 'https:' && (host === 'wa.me' || host === 'api.whatsapp.com' || host === 'web.whatsapp.com')) {
      emit('whatsapp_click');
    } else if (url.protocol === 'https:' && socials.has(host)) {
      emit('social_click', { network: socials.get(host) });
    } else if (url.origin === location.origin && /^\/shows\/[^/]+\/evento\.ics$/.test(url.pathname)) {
      emit('calendar_click');
    }
  }

  document.addEventListener('click', trackClick);
  document.addEventListener('auxclick', trackClick);
  window.clubeAnalytics = Object.freeze({
    setConsent,
    recordForm(type) {
      if (forms.has(type)) emit('form_success', { form_type: type });
    },
  });
  initPreferences();
})();
