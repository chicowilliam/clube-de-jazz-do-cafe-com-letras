const CONTACTS = 'https://api.egoiapp.com/lists/';
const LIST_ID = /^[1-9]\d{0,14}$/;

export function newsletterConfigured(env) {
  return Boolean(env.EGOI_API_KEY || env.EGOI_LIST_ID);
}

export async function subscribeNewsletter(email, env) {
  const key = env.EGOI_API_KEY?.trim();
  const list = env.EGOI_LIST_ID?.trim();
  if (!key || !LIST_ID.test(list ?? '')) return 503;
  try {
    const url = CONTACTS + list + '/contacts';
    const signal = AbortSignal.timeout(8000);
    const response = await fetch(url, {
      method: 'POST',
      headers: { Apikey: key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ base: { email } }),
      redirect: 'manual',
      signal,
    });
    void response.body?.cancel().catch(() => {});
    if (response.status === 201) return 200;
    if (response.status === 409) {
      const query = new URLSearchParams({ email, limit: '10' });
      const lookup = await fetch(url + '?' + query, {
        headers: { Apikey: key }, redirect: 'manual', signal,
      });
      if (lookup.ok) {
        const { items } = await lookup.json();
        if (Array.isArray(items) && items.some(({ base }) =>
          base?.email?.toLowerCase() === email.toLowerCase() &&
          base.status === 'active' && base.email_status === 'active')) return 200;
      } else {
        void lookup.body?.cancel().catch(() => {});
      }
    }
    console.error({ event: 'newsletter_delivery_failed', upstream_status: response.status });
  } catch (error) {
    console.error({ event: 'newsletter_delivery_failed', reason: error?.name === 'TimeoutError' ? 'timeout' : 'request_failed' });
  }
  return 502;
}
