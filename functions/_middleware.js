import { dateInSaoPaulo } from '../scripts/schedule-clock.mjs';
import variantsByPath, { legacyShowPaths } from '../scripts/schedule-data.generated.mjs';
import { readStatistics } from './api/youtube.js';

export async function serveSchedule({ request, env, next }, now = Date.now()) {
  const url = new URL(request.url);
  const { pathname } = url;
  if (request.method === 'GET' || request.method === 'HEAD') {
    const legacyShow = pathname === '/show/' || pathname === '/show';
    const agenda = pathname === '/agenda/' || pathname === '/agenda';
    const id = url.searchParams.get('id');
    if (legacyShow || (agenda && (id !== null || pathname === '/agenda'))) {
      const match = Object.hasOwn(legacyShowPaths, id) ? legacyShowPaths[id] : undefined;
      if (legacyShow && id !== null && !match) return next();
      url.pathname = match || '/agenda/';
      url.searchParams.delete('id');
      return Response.redirect(url, 301);
    }
  }
  if (pathname.startsWith('/_programacao/')) return new Response(null, { status: 404 });

  const variants = variantsByPath[pathname];
  if (!variants || (request.method !== 'GET' && request.method !== 'HEAD')) return next();

  const today = dateInSaoPaulo(now);
  const chosen = variants.findLast(([date, end]) => date < today || (date === today && (end === null || end <= now)));
  const variant = chosen ?? variants[0];
  const assetUrl = new URL(variant[2], request.url);
  const asset = await env.ASSETS.fetch(new Request(assetUrl, { method: request.method, redirect: 'manual' }));
  const headers = new Headers(asset.headers);
  headers.set('Cache-Control', 'no-store');
  if (asset.status !== 200) {
    headers.delete('Content-Encoding');
    headers.delete('Content-Length');
    return new Response(null, { status: 503, headers });
  }
  const response = new Response(asset.body, { headers });
  if (pathname === '/amigos-do-clube/' && request.method === 'GET') {
    const year = today.slice(0, 4);
    if (year <= variant[0].slice(0, 4)) return response;
    return new HTMLRewriter().on('[data-mural-ano]', {
      element(element) { element.setInnerContent(year); },
    }).transform(response);
  }
  if (pathname !== '/' || request.method !== 'GET') return response;
  const stats = await readStatistics(env);
  if (!stats) return response;
  const number = new Intl.NumberFormat('pt-BR');
  const subscribers = stats.subscriberCount < 1000 ? number.format(stats.subscriberCount)
    : number.format(stats.subscriberCount / 1000) + ' mil';
  return new HTMLRewriter().on('[data-youtube-statistics]', {
    element(element) {
      element.setInnerContent(`${number.format(stats.videoCount)} vídeos e ${subscribers} inscritos no nosso canal. `);
    },
  }).transform(response);
}

export function onRequest(context) {
  return serveSchedule(context);
}
