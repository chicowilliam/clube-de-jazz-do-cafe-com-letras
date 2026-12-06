import assert from 'node:assert/strict';
import test from 'node:test';
import { onRequestPost } from '../functions/api/forms.js';

const env = { EGOI_API_KEY: 'fixture', EGOI_LIST_ID: '3' };
const submit = (data, bindings = env) => onRequestPost({
  request: new Request('https://site.example.test/api/forms', {
    method: 'POST', body: JSON.stringify(data),
  }),
  env: bindings,
});
const newsletter = { form: 'newsletter', email: 'ouvinte@example.test' };

test('newsletter envia somente o e-mail à lista configurada no E-goi', async (t) => {
  const send = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://api.egoiapp.com/lists/3/contacts');
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.Apikey, 'fixture');
    assert.equal(options.redirect, 'manual');
    assert.deepEqual(JSON.parse(options.body), { base: { email: newsletter.email } });
    return new Response(null, { status: 201 });
  });
  assert.deepEqual(await (await submit({ ...newsletter, page: '/', extra: 'ignorado' })).json(), { ok: true });
  assert.equal(send.mock.callCount(), 1);
});

test('newsletter bloqueia e-mail inválido, isca e ajustes incompletos antes de chamar o provedor', async (t) => {
  const send = t.mock.method(globalThis, 'fetch', async () => new Response());
  assert.equal((await submit({ form: 'newsletter' })).status, 400);
  assert.equal((await submit({ ...newsletter, website: 'isca' })).status, 200);
  assert.equal((await submit(newsletter, { EGOI_API_KEY: 'fixture' })).status, 503);
  assert.equal(send.mock.callCount(), 0);
});

test('erro do E-goi não revela o retorno nem registra sucesso falso', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('diagnóstico privado', { status: 403 }));
  const log = t.mock.method(console, 'error', () => {});
  const response = await submit(newsletter);
  assert.equal(response.status, 502);
  assert.equal((await response.json()).ok, false);
  assert.deepEqual(log.mock.calls[0].arguments, [{ event: 'newsletter_delivery_failed', upstream_status: 403 }]);
});

test('demais formulários e ambiente legado preservam o webhook existente', async (t) => {
  const legacy = { FORMS_WEBHOOK_URL: 'https://webhook.example.test/' };
  const send = t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url, legacy.FORMS_WEBHOOK_URL);
    return new Response(null, { status: 204 });
  });
  assert.equal((await submit({ form: 'escola' }, { ...env, ...legacy })).status, 200);
  assert.equal((await submit(newsletter, legacy)).status, 200);
  assert.equal(send.mock.callCount(), 2);
});

test('409 só é sucesso quando a lista confirma a inscrição ativa do mesmo e-mail', async (t) => {
  t.mock.method(console, 'error', () => {});
  const methods = [];
  let contact = { email: newsletter.email, status: 'active', email_status: 'active' };
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    methods.push(options.method ?? 'GET');
    if (options.method === 'POST') return new Response(null, { status: 409 });
    const lookup = new URL(url);
    assert.equal(lookup.pathname, '/lists/3/contacts');
    assert.equal(lookup.searchParams.get('email'), newsletter.email);
    return Response.json({ items: [ { base: contact } ] });
  });
  assert.equal((await submit(newsletter)).status, 200);
  contact = { ...contact, email_status: 'inactive' };
  assert.equal((await submit(newsletter)).status, 502);
  contact = { ...contact, email_status: 'active', email: 'outro@example.test' };
  assert.equal((await submit(newsletter)).status, 502);
  assert.deepEqual(methods, ['POST', 'GET', 'POST', 'GET', 'POST', 'GET']);
});

test('não segue redirecionamentos do E-goi nem encaminha a chave a outro destino', async (t) => {
  t.mock.method(console, 'error', () => {});
  const send = t.mock.method(globalThis, 'fetch', async (_, options) => {
    assert.equal(options.redirect, 'manual');
    return Response.redirect('https://outro.example.test/', 302);
  });
  assert.equal((await submit(newsletter)).status, 502);
  assert.equal(send.mock.callCount(), 1);
});
