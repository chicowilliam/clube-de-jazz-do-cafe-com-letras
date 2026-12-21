#!/usr/bin/env node
/**
 * Build do site do Clube de Jazz do Café com Letras.
 * Sem dependências: usa apenas Node.js (>= 18).
 *
 *  - Monta as páginas de src/pages com os partials (header/footer) e o <head> com SEO.
 *  - Gera a agenda, a Home e as páginas de show a partir de src/data/shows.json.
 *  - Gera sitemap.xml, robots.txt e um arquivo .ics por show.
 *  - Publica assets referenciados com hash de conteúdo e copia public/ para dist/.
 *
 * Variáveis de ambiente (opcionais, ver .env.example):
 *  SITE_URL                    URL pública do site (padrão: src/data/site.json)
 *  CF_WEB_ANALYTICS_TOKEN      token do Cloudflare Web Analytics (habilita o carregamento após aceite)
 *  BUILD_DATE                  AAAA-MM-DD para simular "hoje" (padrão: data atual em America/Sao_Paulo)
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { firstStart, prepareShows, scheduleOn } from './shows.mjs';
import { addDays } from './schedule-clock.mjs';
import { prepararMural, renderMural } from './amigos.mjs';
import * as C from './components.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'src');
const DIST = join(ROOT, 'dist');

const read = (p) => readFileSync(join(SRC, p), 'utf8');
const readJSON = (p) => JSON.parse(read(p));

const site = readJSON('data/site.json');
const buildDate = process.env.BUILD_DATE || undefined;
const buildTime = new Date();
const initialSchedule = prepareShows(readJSON('data/shows.json'), {
  now: buildTime,
  buildDate,
  assetDir: new URL('../src/assets/', import.meta.url),
});
const { shows: SHOWS } = initialSchedule;
const mural = prepararMural(readJSON('data/amigos.json'));
const AMIGOS_PATH = '/amigos-do-clube/';
// Avisos da agenda (férias coletivas, evento fechado): aparecem na Home e na Agenda, sem página própria nem ingresso.
const AVISOS = (readJSON('data/shows.json').avisos || []).map((a, i) => {
  const ok = a && /^\d{4}-\d{2}-\d{2}$/.test(a.date) && /^\d{4}-\d{2}-\d{2}$/.test(a.until || a.date) && typeof a.title === 'string' && a.title.trim();
  if (!ok) throw new Error(`shows.json: avisos[${i}] inválido (date, until opcional, title obrigatórios)`);
  return { ...a, until: a.until || a.date };
}).sort((a, b) => a.date.localeCompare(b.date));
const showParts = readJSON('templates/show-parts.json');

const SITE_URL = (process.env.SITE_URL || site.site_url_default).replace(/\/$/, '');
const absoluteUrl = (value) => new URL(value, SITE_URL + '/').href;
const CF_TOKEN = (process.env.CF_WEB_ANALYTICS_TOKEN || '').trim();
const GA_ID = (process.env.GA4_MEASUREMENT_ID || '').trim();
const GTM_ID = (process.env.GTM_CONTAINER_ID || '').trim();
if (CF_TOKEN && !/^[\w-]+$/.test(CF_TOKEN)) throw new Error('CF_WEB_ANALYTICS_TOKEN inválido.');
if ((GA_ID && !/^G-[A-Z0-9]+$/.test(GA_ID)) || (GTM_ID && !/^GTM-[A-Z0-9]+$/.test(GTM_ID)) || (GA_ID && GTM_ID)) {
  throw new Error('Configure apenas GA4_MEASUREMENT_ID ou GTM_CONTAINER_ID com um ID válido.');
}
const GOOGLE_TAG_ORIGIN = 'https://www.googletagmanager.com';
const GOOGLE_ANALYTICS_ORIGIN = 'https://*.google-analytics.com';
const TURNSTILE_ENABLED = process.env.TURNSTILE_ENABLED === 'true';
const TURNSTILE_SITE_KEY = (process.env.TURNSTILE_SITE_KEY || '').trim();
if (TURNSTILE_ENABLED && !/^[A-Za-z0-9_-]+$/.test(TURNSTILE_SITE_KEY)) {
  throw new Error('Defina TURNSTILE_SITE_KEY para habilitar o Turnstile no build.');
}
const TURNSTILE_ORIGIN = 'https://challenges.cloudflare.com';

const assetUrls = new Map();
function versionAsset(path) {
  if (assetUrls.has(path)) return assetUrls.get(path);

  const ext = extname(path);
  const source = readFileSync(join(SRC, path));
  // O hash do CSS inclui as URLs finais das fontes.
  const content = ext === '.css' || ext === '.js'
    ? rewriteAssets(source.toString('utf8'))
    : source;
  const hash = createHash('sha256').update(content).digest('hex').slice(0, 16);
  const url = `/static${path.slice('/assets'.length, -ext.length)}.${hash}${ext}`;
  const file = join(DIST, url);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
  assetUrls.set(path, url);
  return url;
}

function rewriteAssets(text) {
  return text.replace(/(?<=[\s"'(=])((?:https?:\/\/[^/\s"'<>]+)?)(\/assets\/(?:[\w.-]+\/)*[\w.-]+\.\w+)/g,
    (url, origin, path) => !origin || origin === SITE_URL ? origin + versionAsset(path) : url);
}

const T = {
  homeEscola: read('templates/home-escola-row.html'),
  escolaRow: read('templates/escola-row.html'),
  show: read('templates/show.html'),
};

// ------------------------------------------------------------------ utilidades
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fill = (tpl, data) => tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => (k in data ? data[k] : ''));
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const hora = (v) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(v).trim()); return m ? `${Number(m[1])}h${m[2] === '00' ? '' : m[2]}` : v; };
const showUrl = (s) => `/shows/${s.slug}/`;
const parts = (s) => { const [y, m, d] = s.date.split('-'); return { y, m: Number(m), d }; };
const dayLabel = (s) => { const { m, d } = parts(s); return `${s.weekday}, ${d}/${String(m).padStart(2, '0')}`; };
const splitTitle = (t) => { const m = /^(.*?)(?::\s+|\s+-\s+)(.+)$/.exec(t); return m ? [m[1].trim(), m[2].trim()] : [t, '']; };
const isSympla = (s) => {
  const host = new URL(s.tickets_url).hostname;
  return host === 'sympla.com.br' || host.endsWith('.sympla.com.br');
};

const isDistinctShowTime = (t) => /^(primeiro|segundo) show\b/i.test(t.label);

function timeRows(s) {
  const primeiroSet = /^primeiro set$/i;
  const segundoSet = /^segundo set$/i;
  const showEmDoisSets = s.times.some((t) => primeiroSet.test(t.label))
    && s.times.some((t) => segundoSet.test(t.label))
    && !s.times.some(isDistinctShowTime);
  const times = showEmDoisSets ? s.times.filter((t) => !segundoSet.test(t.label)) : s.times;
  return times.map((t) => {
    let label = t.label;
    if (/^abertura da casa$/i.test(label)) label = 'Casa abre';
    else if (primeiroSet.test(label)) label = showEmDoisSets ? 'Horário' : '1º set';
    else if (segundoSet.test(label)) label = '2º set';
    else if (/^primeiro show/i.test(label)) label = '1º show' + label.replace(/^primeiro show\s*-?\s*/i, ' · ');
    else if (/^segundo show/i.test(label)) label = '2º show' + label.replace(/^segundo show\s*-?\s*/i, ' · ');
    return { label, value: hora(t.value) };
  });
}
function timesShort(s) {
  const end = s.times.find((t) => /encerramento/i.test(t.label));
  const open = s.times.find((t) => /abertura/i.test(t.label));
  if (end && open) return `${hora(open.value)} às ${hora(end.value)}`;
  return timeRows(s).filter((r) => r.label !== 'Casa abre').map((r) => r.label === 'Horário' ? r.value : `${r.label.split(' · ')[0]} ${r.value}`).join(' · ');
}
function timesLong(s, hoje = false) {
  const short = timesShort(s);
  if (s.times.some((t) => /encerramento/i.test(t.label))) return short;
  const open = s.times.find((t) => /abertura/i.test(t.label));
  if (hoje) {
    const showsDistintos = s.times.some(isDistinctShowTime);
    const inicio = showsDistintos ? short : `Show às ${hora(firstStart(s))}`;
    return open ? `${inicio} · Casa abre às ${hora(open.value)}` : inicio;
  }
  return open ? `Casa abre ${hora(open.value)} · ${short}` : short;
}

// ------------------------------------------------------------------ <head>
function head({ title, description, path, image, imageAlt = site.name, jsonld = [], type = 'website' }) {
  const url = absoluteUrl(path);
  const img = absoluteUrl(image || '/assets/img/og-clube-de-jazz.jpg');
  const dimensions = image ? '' : '\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">';
  const ld = jsonld.map((o) => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', ...o }).replace(/</g, '\\u003c')}</script>`).join('\n');
  const analyticsPage = path.startsWith('/shows/') ? '/shows/' : path;
  const analytics = GA_ID || GTM_ID || CF_TOKEN
    ? `<script defer src="/assets/js/analytics.js" data-provider="${GA_ID ? 'ga4' : GTM_ID ? 'gtm' : ''}" data-tag-id="${GA_ID || GTM_ID}" data-page="${analyticsPage}"${CF_TOKEN ? ' data-cloudflare="true"' : ''}></script>`
    : '';
  return `<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${url}">
<meta name="theme-color" content="#0F0E0D">
<meta property="og:site_name" content="${esc(site.name)}">
<meta property="og:locale" content="${site.locale}">
<meta property="og:type" content="${type}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${img}">${dimensions}
<meta property="og:image:alt" content="${esc(imageAlt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${img}">
<meta name="twitter:image:alt" content="${esc(imageAlt)}">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<link rel="preload" href="/assets/fonts/Anton-Latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/assets/fonts/Playfair-Variable.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/css/site.css">
${analytics}
<script defer src="/assets/js/site.js"></script>
${ld}`;
}

const IDENTITY = {
  name: site.name,
  url: SITE_URL + '/',
  telephone: site.phone,
  email: site.email,
  address: {
    '@type': 'PostalAddress', streetAddress: site.address.street, addressLocality: site.address.city,
    addressRegion: site.address.region, postalCode: site.address.postal_code, addressCountry: site.address.country,
  },
  sameAs: Object.values(site.social),
};
const VENUE = {
  '@type': 'MusicVenue',
  '@id': `${SITE_URL}/#venue`,
  ...IDENTITY,
  description: 'Casa de jazz ao vivo e música instrumental na Savassi, em Belo Horizonte.',
  hasMap: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${site.name}, ${site.address.street}, ${site.address.city}`)}`,
  openingHoursSpecification: {
    '@type': 'OpeningHoursSpecification',
    dayOfWeek: site.opening.days.map((day) => 'https://schema.org/' + day),
    opens: site.opening.time,
  },
  image: absoluteUrl('/assets/img/fotos/hero-clube.jpg'),
};
const ORGANIZATION = {
  '@type': 'Organization',
  '@id': `${SITE_URL}/#organization`,
  ...IDENTITY,
  logo: SITE_URL + '/assets/img/marca/logo-clube-de-jazz-branco.png',
  location: { '@id': VENUE['@id'] },
};
const WEBSITE = {
  '@type': 'WebSite',
  '@id': `${SITE_URL}/#website`,
  name: site.name,
  url: SITE_URL + '/',
  inLanguage: site.locale.replace('_', '-'),
  publisher: { '@id': ORGANIZATION['@id'] },
  about: { '@id': VENUE['@id'] },
};
function eventLD(s, upcoming) {
  const url = SITE_URL + showUrl(s);
  const names = [...new Set(s.formation.filter(({ role }) => role.trim()).map(({ name }) => name))];
  return {
    '@type': 'MusicEvent', '@id': url + '#event', name: s.title,
    startDate: s.startsAt,
    ...(s.endsAt && { endDate: s.endsAt }),
    ...(upcoming && { eventStatus: 'https://schema.org/EventScheduled' }),
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: VENUE,
    image: absoluteUrl(s.image),
    description: s.description[0],
    url,
    ...(names.length && { performer: names.map((name) => ({ '@type': 'Person', name })) }),
    ...(s.prices.some(({ label, value }) => label === 'Entrada' && /^gratuita\b/i.test(value)) && { isAccessibleForFree: true }),
    ...(upcoming && isSympla(s) && { offers: {
      '@type': 'Offer',
      url: s.tickets_url,
      priceCurrency: 'BRL',
      ...(s.availability === 'esgotado' && { availability: 'https://schema.org/SoldOut' }),
      ...(s.availability === 'ultimos' && { availability: 'https://schema.org/InStock' }),
    } }),
  };
}

function showBreadcrumb(show) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Agenda', item: SITE_URL + '/agenda/' },
      { '@type': 'ListItem', position: 2, name: show.title, item: SITE_URL + showUrl(show) },
    ],
  };
}

// ------------------------------------------------------------------ montagem
const DOCK = {
  agenda: false,
  aovivo: { href: site.social.youtube, label: 'Abrir o canal', externo: true },
  eventos: { href: '#orcamento', label: 'Pedir orçamento' },
  visite: { href: '#perguntas', label: 'Perguntas frequentes' },
};

function layout({ body, headHtml, nav = null, home = false, dock = DOCK[nav] }) {
  const html = `<div id="site-page">
${C.topo(nav, { home })}
<main id="conteudo" tabindex="-1">
${body}
</main>
${C.rodape(site, { analytics: Boolean(GA_ID || GTM_ID || CF_TOKEN) })}
${C.dock(dock)}
${C.whatsapp(site)}
</div>
${C.folha(nav, site)}`;
  if (TURNSTILE_ENABLED && /<form\b[^>]*\bdata-form=/.test(html)) {
    headHtml = headHtml.replace('<script defer src="/assets/js/site.js">',
      `<script defer data-turnstile-sitekey="${TURNSTILE_SITE_KEY}" src="${TURNSTILE_ORIGIN}/turnstile/v0/api.js?render=explicit"></script>\n<script defer src="/assets/js/site.js">`);
  }
  return rewriteAssets(`<!doctype html>\n<html lang="pt-BR">\n<head>\n${headHtml}\n</head>\n<body>\n${html}\n</body>\n</html>\n`);
}

function out(path, html) {
  const file = path.endsWith('/') ? join(DIST, path, 'index.html') : join(DIST, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
}

function showView(s, { today, upcomingSlugs }, { destaque = false, hoje = false } = {}) {
  const { m, d } = parts(s);
  const [nome, complemento] = splitTitle(s.title);
  const passado = !upcomingSlugs.has(s.slug);
  const availability = ['esgotado', 'ultimos'].includes(s.availability) ? s.availability : '';
  return {
    data: s.date, dia: d, mes: m, semana: s.weekday, semanaCurta: s.weekday.slice(0, 3).toLowerCase(),
    nome, titulo: s.title, nomeCurto: escolaName(s), sub: [complemento, s.subtitle].filter(Boolean),
    imagem: s.image, url: showUrl(s), categorias: s.categories,
    tags: s.tags.join(' · '), inicio: hora(firstStart(s)), horario: destaque ? timesLong(s, hoje) : timesShort(s),
    passado, noite: s.noite || '',
    status: passado ? 'encerrado' : availability || (s.date === today ? 'hoje' : ''),
    ingressos: { url: s.tickets_url, rotulo: s.tickets_label },
  };
}
const WEEKDAY_FMT = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', weekday: 'long' });
function avisoView(a) {
  const [, m, d] = a.date.split('-');
  const semana = WEEKDAY_FMT.format(new Date(a.date + 'T00:00:00Z')).split('-')[0];
  const semanaCap = semana.charAt(0).toUpperCase() + semana.slice(1);
  return { aviso: true, data: a.date, dia: d, mes: Number(m), semana: semanaCap, semanaCurta: semana.slice(0, 3), nome: a.title, titulo: a.title,
    sub: a.subtitle ? [a.subtitle] : [], horario: a.label || '', categorias: [] };
}
const avisosAtivos = (today) => AVISOS.filter((a) => a.until >= today);
// Junta shows e avisos em ordem de data (aviso antes dos shows do mesmo dia).
function comAvisos(views, today, { limiteData } = {}) {
  const avisos = avisosAtivos(today).filter((a) => !limiteData || a.date <= limiteData).map(avisoView);
  return [...views, ...avisos].sort((x, y) => x.data.localeCompare(y.data) || (y.aviso ? 1 : 0) - (x.aviso ? 1 : 0));
}

function escolaName(s) {
  if (/^Escola do Jazz$/i.test(s.title.trim())) return s.subtitle.replace(/^com a\s+/i, '').replace(/^./, (c) => c.toUpperCase());
  return splitTitle(s.title)[0];
}
function escolaWhen(s, long) {
  if (s.times.some((t) => /encerramento/i.test(t.label))) return `${s.weekday} · ${timesShort(s)}`;
  const set = s.times.find((t) => /primeiro set/i.test(t.label));
  const open = s.times.find((t) => /abertura/i.test(t.label));
  return long && open && set ? `${s.weekday} · casa abre ${hora(open.value)} · show às ${hora(set.value)}` : `${s.weekday} · ${hora(set ? set.value : firstStart(s))}`;
}
const ddmm = (s) => { const { m, d } = parts(s); return `${d}/${String(m).padStart(2, '0')}`; };

// --- Home
function renderHome(schedule) {
  const { today, upcoming } = schedule;
  let body = read('pages/index.html');
  const next = upcoming[0];
  const isToday = next?.date === today;
  const openingLink = next
    ? `<p class="abertura__hoje"><a href="${showUrl(next)}"><span class="label">${isToday ? 'Hoje no Clube' : `Próximo show · ${esc(dayLabel(next))}`}</span><strong>${esc(next.title)}</strong></a></p>`
    : '';
  const nextShows = upcoming.slice(0, 13);
  body = body.replace('<!--@chancela-->', C.chancela())
    .replace('<!--@home-hoje-->', openingLink)
    .replace('<!--@home-next-->', next ? C.destaque(showView(next, schedule, { destaque: true, hoje: isToday }), isToday) : '<p class="vazio">Em breve, novas datas na agenda.</p>')
    .replace('<!--@home-upcoming-->', nextShows.length || avisosAtivos(today).length
      ? C.setlist(comAvisos(nextShows.map((s) => showView(s, schedule)), today,
        { limiteData: nextShows.length === 13 ? nextShows.at(-1).date : undefined }))
      : '<p class="vazio">Nenhum show programado no momento.</p>');
  const esc3 = upcoming.filter((s) => s.escola).slice(0, 3);
  const year = today.slice(0, 4);
  body = body.replace('<!--@home-escola-->', esc3.map((s) => {
    const eventYear = s.date.slice(0, 4);
    return fill(T.homeEscola, {
      ddmm: ddmm(s) + (eventYear === year || s.slug === '2027-01-19-ensaio-aberto-bracher-quarteto' ? '' : '/' + eventYear),
      name: esc(escolaName(s)), when: esc(escolaWhen(s)),
    });
  }).join('\n'));
  return layout({
    body, home: true,
    headHtml: head({
      title: 'Clube de Jazz do Café com Letras · Jazz ao vivo na Savassi, BH',
      description: 'Clube de Jazz do Café com Letras, na Savassi, em Belo Horizonte. Confira a agenda de jazz e música instrumental ao vivo e os ingressos de cada show.',
      path: '/', jsonld: [VENUE, ORGANIZATION, WEBSITE],
    }),
  });
}

// --- Agenda
function renderAgenda(schedule) {
  const { upcoming, upcomingSlugs } = schedule;
  let body = read('pages/agenda.html');
  const months = new Map();
  for (const view of comAvisos(upcoming.map((show) => showView(show, schedule)), schedule.today)) {
    const key = view.data.slice(0, 7);
    if (!months.has(key)) months.set(key, []);
    months.get(key).push(view);
  }
  const groups = [...months].map(([key, list]) => `<section class="agenda-mes" data-mes aria-labelledby="mes-${key}">
    <h2 class="mes" id="mes-${key}">${MESES[list[0].mes - 1]} ${key.slice(0, 4)}</h2>
    ${C.setlist(list)}
  </section>`).join('\n');
  const archive = SHOWS.filter((s) => !upcomingSlugs.has(s.slug)).reverse();
  const recent = archive.slice(0, 6);
  const older = archive.slice(6);
  body = body.replace('<!--@agenda-contagem-->', `${upcoming.length} ${upcoming.length === 1 ? 'show' : 'shows'}`)
    .replace('<!--@agenda-->', groups)
    .replace('<!--@agenda-passados-->', `<section class="secao secao--neutra" id="agenda-passados" aria-labelledby="agenda-passados-titulo"><div class="wrap">
      <div class="cabeca"><h2 class="t-2" id="agenda-passados-titulo">Arquivo de shows passados</h2></div>
      ${recent.length ? C.setlist(recent.map((s) => showView(s, schedule))) : '<p class="meta">Nenhum show anterior disponível.</p>'}
      ${older.length ? `<details class="secao-link" data-arquivo-shows>
        <summary class="btn btn--linha">Ver todos os shows anteriores</summary>
        <div class="secao-link" data-arquivo-lista>${C.setlist(older.map((s) => showView(s, schedule)))}</div>
        <button type="button" class="btn btn--linha secao-link" data-arquivo-mais hidden>Carregar mais shows anteriores</button>
      </details>` : ''}
      <p class="secao-link"><a class="link-forte" href="/ao-vivo/">Perdeu algum? Assista no Ao vivo →</a></p>
    </div></section>`);
  return layout({
    body, nav: 'agenda',
    headHtml: head({
      title: 'Agenda de shows · Clube de Jazz do Café com Letras',
      description: 'Próximos shows de jazz e música instrumental no Clube de Jazz do Café com Letras, na Savassi, em Belo Horizonte.',
      path: '/agenda/', jsonld: [{ '@type': 'ItemList', itemListElement: upcoming.filter((s) => !s.categories.includes('evento')).map((s, i) => ({ '@type': 'ListItem', position: i + 1, url: absoluteUrl(showUrl(s)) })) }],
    }),
  });
}

// --- Páginas de show
function renderDescription(paragraphs) {
  return paragraphs.map((p, i) => fill(i === 0 ? showParts['lead-p'] : showParts['desc-p'], { text: esc(p) })).join('\n');
}

function renderShow(s, schedule) {
  const [main] = splitTitle(s.title);
  const view = showView(s, schedule, { destaque: true });
  let body = T.show.replace(/<!--@(?:event-date|ticket)-(?:start|end)-->/g, '').replace('<!--@next-show-->', '');
  body = fill(body, {
    breadcrumb_label: 'Localização na agenda', breadcrumb_url: '/agenda/', breadcrumb_text: 'Agenda',
    about_title: 'Sobre o show',
    image: s.image, title_attr: esc(s.title), title_main: esc(main),
    eyebrow: esc(s.weekday.toLowerCase() + ", " + (view.passado ? s.date.slice(0, 4) : view.inicio)),
    status: C.statusTag(view), ticket_button: C.botaoIngressos(view, { bloco: true }),
    ticket_note_hidden: view.passado ? ' hidden' : '',
    date_short: ddmm(s), full_date: esc(s.weekday + ', ' + Number(view.dia) + ' de ' + MESES[view.mes - 1] + ' de ' + s.date.slice(0, 4)),
    event_date: s.date,
    tickets_note: s.tickets_note || (isSympla(s) ? 'Compra segura pelo Sympla' : 'Venda feita pelo parceiro do evento'),
    ics_url: showUrl(s) + 'evento.ics', url: SITE_URL + showUrl(s),
  });
  const subText = view.sub.join(' · ');
  body = body.replace('<!--@title-sub-->', subText ? fill(showParts['sub-p'], { text: esc(subText) }) : '');
  body = body.replace('<!--@description-->', renderDescription(s.description));
  if (s.formation.length) {
    const items = s.formation.map((f) => (f.role
      ? fill(showParts['formation-item'], { name: esc(f.name), role: esc(f.role) })
      : `<li class="grupo">${esc(f.name)}</li>`)).join('\n');
    body = body.replace('<!--@formation-->', `${showParts['formation-h2']}\n${showParts['formation-grid-open']}\n${items}\n</ul></section>`);
  } else body = body.replace('<!--@formation-->', '');
  body = body.replace('<!--@video-->', s.youtube ? fill(showParts['video-block'], { youtube: esc(s.youtube), title_attr: esc(s.title) }) : '');
  body = body.replace('<!--@bomsaber-->', isSympla(s) ? showParts['bomsaber-block'] : '');
  body = body.replace('<!--@aside-rows-->', timeRows(s).map((r) => fill(showParts['aside-row'], { label: esc(r.label), value: esc(r.value) })).join('\n'));
  const more = schedule.upcoming.filter((x) => x.slug !== s.slug && x.startsAt >= s.startsAt).slice(0, 3);
  if (more.length) {
    body = body.replace('<!--@more-->', C.setlist(more.map((x) => showView(x, schedule))))
      .replace('<!--@more-start-->', '').replace('<!--@more-end-->', '');
  } else {
    body = body.replace(/<!--@more-start-->[\s\S]*<!--@more-end-->/, '');
  }
  const desc = (s.description.find((p) => p.length > 60) || s.description[0] || s.title).replace(/\s+/g, ' ');
  return layout({
    body, nav: 'agenda',
    dock: view.passado ? { href: '/agenda/', label: 'Ver a agenda' } : { html: C.botaoIngressos(view) },
    headHtml: head({
      title: `${s.title} · ${dayLabel(s)}/${s.date.slice(0, 4)} · Clube de Jazz`,
      description: desc.length > 155 ? desc.slice(0, 152).replace(/\s+\S*$/, '') + '…' : desc,
      path: showUrl(s), image: s.image, imageAlt: s.title, type: 'article', jsonld: [...(s.categories.includes('evento') ? [] : [eventLD(s, !view.passado)]), showBreadcrumb(s)],
    }),
  });
}

function foldCalendarLine(line) {
  let result = '';
  let bytes = 0;
  for (const char of line) {
    const size = Buffer.byteLength(char);
    if (bytes + size > 75) {
      result += '\r\n ';
      bytes = 1;
    }
    result += char;
    bytes += size;
  }
  return result;
}

function ics(s) {
  const utc = (value) => new Date(value).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const icsEsc = (t) => String(t).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n?|\n/g, '\\n');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Clube de Jazz do Cafe com Letras//Site//PT', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT', `UID:${s.slug}@clubedejazzdocafe.com`, `DTSTAMP:${utc(new Date())}`,
    `DTSTART:${utc(s.startsAt)}`,
    ...(s.endsAt ? [`DTEND:${utc(s.endsAt)}`] : []),
    `SUMMARY:${icsEsc(s.title)}`,
    `LOCATION:${icsEsc(`${site.name}, ${site.address.street}, ${site.address.district}, ${site.address.city} - ${site.address.region}`)}`,
    `URL:${SITE_URL}${showUrl(s)}`,
    `DESCRIPTION:${icsEsc(`Ingressos: ${s.tickets_url}`)}`,
    'END:VEVENT', 'END:VCALENDAR', '',
  ].map(foldCalendarLine).join('\r\n');
}

// --- Perfis permanentes das bandas residentes
const RESIDENT_BANDS = readJSON('data/resident-bands.json').map(({ titlePattern, ...band }) => ({
  ...band, matches: new RegExp(titlePattern, 'i'),
}));

function renderResidentBand(band, schedule) {
  const next = schedule.upcoming.find((show) => band.matches.test(show.title));
  const body = fill(T.show
    .replace(/<!--@event-date-start-->[\s\S]*?<!--@event-date-end-->/, '')
    .replace(/<!--@ticket-start-->[\s\S]*?<!--@ticket-end-->/, '')
    .replace(/<!--@more-start-->[\s\S]*?<!--@more-end-->/, ''), {
    breadcrumb_label: 'Localização no site', breadcrumb_url: '/o-clube/#bandas-residentes', breadcrumb_text: 'Bandas residentes',
    image: band.image, title_attr: esc(band.name), title_main: esc(band.name), about_title: 'Sobre a banda',
  })
    .replace('<!--@description-->', renderDescription(band.description))
    .replace(/<!--@(?:title-sub|formation|video|bomsaber)-->/g, '')
    .replace('<!--@next-show-->', next ? `<section class="show__secao" aria-labelledby="proximo-show">
      <h2 class="t-3" id="proximo-show">Próximo show</h2>
      <p><a class="link-forte" href="${showUrl(next)}">${esc(next.title)}</a></p>
    </section>` : '');
  return layout({
    body, nav: 'artistas', dock: null,
    headHtml: head({ title: `${band.name} · Clube de Jazz do Café com Letras`, description: band.summary, path: band.path, image: band.image, imageAlt: band.name }),
  });
}

// --- Páginas estáticas
const STATIC = [
  { src: 'artistas', path: '/artistas/', nav: 'artistas', title: 'Quem toca no Clube · Clube de Jazz do Café com Letras', description: 'Artistas e bandas da programação do Clube de Jazz do Café com Letras.' },
  { src: 'visite', path: '/visite/', nav: 'visite', title: 'Visite o Clube · Jazz ao vivo na Savassi, BH', description: 'Veja como chegar ao Clube de Jazz do Café com Letras, na Savassi, em Belo Horizonte. Consulte horários, ingressos e cardápio.' },
  { src: 'ao-vivo', path: '/ao-vivo/', nav: 'aovivo', title: 'Ao vivo no Clube · Clube de Jazz do Café com Letras', description: 'Shows do Clube de Jazz transmitidos ao vivo no YouTube: discos na íntegra, música de Minas, Big Band do Clube e mais.' },
  { src: 'escola-do-jazz', path: '/escola-do-jazz/', nav: 'escola', title: 'A Escola do Jazz · Clube de Jazz do Café com Letras', description: 'Apresentações de escolas de música, masterclasses e ensaios abertos e gratuitos no Clube de Jazz do Café com Letras.' },
  { src: 'festivais', path: '/festivais/', nav: 'festivais', title: 'Festivais · Clube de Jazz do Café com Letras', description: 'Festivais de jazz e música instrumental em Belo Horizonte. Só Bigs de 14 a 16 de maio e Piano Duo de 13 a 17 de julho de 2027.' },
  { src: 'eventos', path: '/eventos/', nav: 'eventos', title: 'Eventos e empresas · Clube de Jazz do Café com Letras', description: 'Eventos corporativos com música ao vivo para até 97 pessoas no Clube de Jazz do Café com Letras, na Savassi.' },
  { src: 'cardapio', path: '/cardapio/', nav: 'cardapio', title: 'Cardápio · Clube de Jazz do Café com Letras', description: 'Tira-gostos e porções, pratos, sobremesas, coquetéis autorais, vinhos e cervejas do Clube de Jazz do Café com Letras.' },
  { src: 'o-clube', path: '/o-clube/', nav: 'clube', title: 'O Clube · Clube de Jazz do Café com Letras', description: 'Jazz de perto, no coração da Savassi. O Clube de Jazz do Café com Letras, o palco e as bandas residentes.' },
  { src: 'amigos-do-clube', path: AMIGOS_PATH, nav: 'amigos', title: 'Amigos do Clube · Clube de Jazz do Café com Letras', description: 'Conheça as seis formas de apoiar o Clube de Jazz e o mural dos Amigos e patrocinadores.', image: '/assets/img/idv/arte-11.jpg' },
];
function renderPage(p, schedule, muralAno) {
  let body = read(`pages/${p.src}.html`);
  if (p.src === 'artistas') {
    const artistas = schedule.upcoming.filter((s) => !s.categories.includes('evento'));
    body = body.replace('<!--@artistas-->', artistas.length
      ? `<ul class="artistas" role="list">${artistas.map((s) => C.artista(showView(s, schedule))).join('\n')}</ul>`
      : '<p class="vazio">Em breve, novas datas na agenda.</p>');
  }
  if (p.src === 'escola-do-jazz') {
    const rows = schedule.upcoming.filter((s) => s.escola).slice(0, 4);
    body = body.replace('<!--@escola-list-->', rows.map((s) => fill(T.escolaRow, { ddmm: ddmm(s), name: esc(escolaName(s)), when: esc(escolaWhen(s, true)) })).join('\n'));
  }
  if (p.path === AMIGOS_PATH) {
    body = body.replace('<!--@ano-->', String(muralAno))
      .replace('<!--@mural-->', () => renderMural(mural.porAno.get(muralAno)));
  }
  return layout({ body, nav: p.nav, headHtml: head({
    title: p.title, description: p.description, path: p.path,
    image: p.image,
  }) });
}

const schedulePages = STATIC.filter(({ src }) => ['artistas', 'escola-do-jazz'].includes(src));

function buildStatic() {
  for (const p of STATIC.filter((page) => !schedulePages.includes(page) && page.path !== AMIGOS_PATH)) {
    out(p.path, renderPage(p));
  }
  const notFound = layout({
    body: read('pages/404.html'),
    headHtml: head({ title: 'Página não encontrada · Clube de Jazz do Café com Letras', description: 'Página não encontrada.', path: '/404' }).replace('<link rel="canonical"', '<meta name="robots" content="noindex">\n<link rel="canonical"'),
  });
  out('404.html', notFound);
}

function buildSchedule() {
  const firstDay = initialSchedule.today;
  const firstTime = buildDate ? -Infinity : buildTime.getTime();
  const dates = new Set();
  const endings = new Map();
  for (const a of AVISOS) {
    if (a.until >= firstDay) { dates.add(a.date); dates.add(addDays(a.until, 1)); }
  }
  for (const show of SHOWS) {
    if (show.date < firstDay) continue;
    if (show.escola) dates.add(show.date.slice(0, 4) + '-01-01');
    dates.add(show.date);
    dates.add(addDays(show.date, 1));
    const end = Date.parse(show.endsAt);
    if (end > firstTime) {
      if (!endings.has(show.date)) endings.set(show.date, new Set());
      endings.get(show.date).add(end);
    }
  }

  // Uma virada é definida pela data local. Encerramentos explícitos usam o instante do evento.
  const transitions = [...new Set([firstDay, ...dates])].filter((date) => date >= firstDay).sort()
    .flatMap((date) => [[date, null], ...[...(endings.get(date) ?? [])].sort((a, b) => a - b).map((end) => [date, end])])
    .slice(1)
    .map(([date, end]) => ({ end, schedule: scheduleOn(SHOWS, date, end ?? -Infinity) }));
  const pages = [
    ['/', renderHome],
    ['/agenda/', renderAgenda],
    ...schedulePages.map((page) => [page.path, (schedule) => renderPage(page, schedule)]),
    ...RESIDENT_BANDS.map((band) => [band.path, (schedule) => renderResidentBand(band, schedule)]),
    ...SHOWS.map((show) => [showUrl(show), (schedule) => renderShow(show, schedule)]),
  ];
  const manifest = {};
  for (const [path, render] of pages) {
    const baseline = render(initialSchedule);
    out(path, baseline);
    const variants = [[firstDay, null, path]];
    const assets = new Map([[baseline, path]]);
    for (const { end, schedule } of transitions) {
      const html = render(schedule);
      if (!assets.has(html)) {
        const hash = createHash('sha256').update(html).digest('hex');
        const asset = `/_programacao/${hash}/`;
        out(asset, html);
        assets.set(html, asset);
      }
      const asset = assets.get(html);
      if (asset !== variants.at(-1)[2]) variants.push([schedule.today, end, asset]);
    }
    if (variants.length > 1) manifest[path] = variants;
  }
  const amigosPage = STATIC.find(({ path }) => path === AMIGOS_PATH);
  const anoAtual = Math.max(mural.primeiroAno, Number(firstDay.slice(0, 4)));
  const anos = new Set([mural.primeiroAno, anoAtual]);
  for (const ano of mural.porAno.keys()) {
    anos.add(ano);
    anos.add(ano + 1);
  }
  manifest[AMIGOS_PATH] = [...anos].sort((a, b) => a - b).map((ano) => {
    const html = renderPage(amigosPage, undefined, ano);
    const asset = ano === anoAtual ? AMIGOS_PATH : `/_programacao/${createHash('sha256').update(html).digest('hex')}/`;
    out(asset, html);
    return [`${String(ano).padStart(4, '0')}-01-01`, null, asset];
  });
  const legacyShowPaths = {};
  for (const [record, path] of [...SHOWS.map((show) => [show, showUrl(show)]), ...AVISOS.map((notice) => [notice, '/agenda/'])]) {
    if (!record.source_url) continue;
    const source = new URL(record.source_url);
    const id = source.searchParams.get('id');
    const domain = new URL(site.site_url_default).hostname;
    if (![domain, 'www.' + domain].includes(source.hostname) || !/^\/show\/?$/.test(source.pathname) || !/^\d+$/.test(id)) continue;
    if (legacyShowPaths[id] && legacyShowPaths[id] !== path) throw new Error(`ID legado ambíguo: ${id}`);
    legacyShowPaths[id] = path;
  }
  writeFileSync(join(ROOT, 'scripts', 'schedule-data.generated.mjs'),
    `export default ${JSON.stringify(manifest)};\nexport const legacyShowPaths = ${JSON.stringify(legacyShowPaths)};\n`);
}

// --- sitemap e robots
function buildSeoFiles() {
  const paths = ['/', '/agenda/', ...STATIC.map((p) => p.path), ...RESIDENT_BANDS.map((band) => band.path), ...SHOWS.map(showUrl)];
  const urlNodes = [...new Set(paths)].map((path) => `  <url><loc>${esc(absoluteUrl(path))}</loc></url>`);

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlNodes.join('\n')}\n</urlset>\n`;
  out('sitemap.xml', xml);
  out('robots.txt', `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /_programacao/\n\nSitemap: ${SITE_URL}/sitemap.xml\n`);
}

// ------------------------------------------------------------------ execução
rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });
cpSync(join(ROOT, 'public'), DIST, { recursive: true });
if (TURNSTILE_ENABLED || CF_TOKEN || GA_ID || GTM_ID) {
  const headers = readFileSync(join(ROOT, 'public', '_headers'), 'utf8');
  writeFileSync(join(DIST, '_headers'), headers.replace(/^(\s*Content-Security-Policy:.*)$/m, (line) => {
    const additions = { 'script-src': [], 'connect-src': [], 'img-src': [] };
    if (CF_TOKEN) {
      additions['script-src'].push('https://static.cloudflareinsights.com');
      additions['connect-src'].push('https://cloudflareinsights.com');
    }
    if (GA_ID || GTM_ID) {
      additions['script-src'].push(GOOGLE_TAG_ORIGIN);
      additions['connect-src'].push(GOOGLE_TAG_ORIGIN, GOOGLE_ANALYTICS_ORIGIN, 'https://*.google.com');
      additions['img-src'].push(GOOGLE_TAG_ORIGIN, GOOGLE_ANALYTICS_ORIGIN);
    }
    if (TURNSTILE_ENABLED) additions['script-src'].push(TURNSTILE_ORIGIN);
    const csp = line.replace(/\b(script-src|connect-src|img-src) [^;]+/g, (directive, key) =>
      [directive, ...additions[key]].join(' '));
    return TURNSTILE_ENABLED ? `${csp}; frame-src ${TURNSTILE_ORIGIN}` : csp;
  }));
}
buildSchedule();
for (const show of SHOWS) out(showUrl(show) + 'evento.ics', ics(show));
buildStatic();
buildSeoFiles();

const count = (dir) => readdirSync(dir, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? count(join(dir, e.name)) : 1), 0);
console.log(`Build concluído em dist/ — ${count(DIST)} arquivos · ${initialSchedule.upcoming.length} shows na agenda (hoje = ${initialSchedule.today}) · SITE_URL = ${SITE_URL}${CF_TOKEN ? ' · analytics ativo' : ''}`);
