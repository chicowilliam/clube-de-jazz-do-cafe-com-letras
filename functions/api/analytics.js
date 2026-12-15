// Preserva a exclusão EEE, GB e CH do modo Lite de Web Analytics.
const excluded = new Set(
  'AT BE BG HR CY CZ DK EE FI FR DE GR HU IS IE IT LV LI LT LU MT NL NO PL PT RO SK SI ES SE CH GB'.split(' '),
);
const headers = { 'Cache-Control': 'private, no-store' };

export function onRequestGet({ request, env }) {
  const country = request.cf?.country;
  const token = env.CF_WEB_ANALYTICS_TOKEN?.trim();
  if (request.headers.get('Sec-GPC') === '1' || !country || country === 'XX' ||
      country === 'T1' || excluded.has(country) || !token || !/^[\w-]+$/.test(token)) {
    return new Response(null, { status: 204, headers });
  }
  return Response.json({ token }, { headers });
}
