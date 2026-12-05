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
    const response = await fetch(CONTACTS + list + '/contacts', {
      method: 'POST',
      headers: { Apikey: key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ base: { email } }),
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    void response.body?.cancel().catch(() => {});
    if (response.status === 201) return 200;
    console.error({ event: 'newsletter_delivery_failed', upstream_status: response.status });
  } catch (error) {
    console.error({ event: 'newsletter_delivery_failed', reason: error?.name === 'TimeoutError' ? 'timeout' : 'request_failed' });
  }
  return 502;
}
