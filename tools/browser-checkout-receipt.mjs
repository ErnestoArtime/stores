import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { chromium } from 'playwright-core';

const assets = resolve('dist/apps/storefront/browser');
const tenant = { id: 'fixture-tenant', slug: 'fixture', name: 'Tienda de prueba', plan: 'starter',
  primary_color: '#245243', accent_color: '#f8c950', currency: 'CUP', features: { delivery: false } };
const store = { id: 'fixture-store', tenant_id: tenant.id, name: 'Sucursal de prueba', type: 'market',
  address: 'Dirección ficticia', city: 'La Habana', municipality: 'Plaza', fulfillment: 'delivery', open_now: true };
const product = { id: 'fixture-product', tenant_id: tenant.id, store_id: store.id, name: 'Arroz de prueba',
  price: 100, stock: 8, unit: 'paquete', status: 'active', description: 'Producto ficticio', sku: 'TEST' };
const requests = [];
const lookups = [];
let lookupPending = false;
const user = { id: 'fixture-shopper', aud: 'authenticated', is_anonymous: true, app_metadata: {}, user_metadata: {} };
const jwt = [Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url'),
  Buffer.from(JSON.stringify({ sub: user.id, role: 'authenticated', exp: 4102444800 })).toString('base64url'), 'fake'].join('.');
const session = { user, access_token: jwt, refresh_token: 'fake-refresh', token_type: 'bearer', expires_in: 3600 };
const rec = { code: 'ORD-5CC31D7DAA01', total: 100 };
const json = (res, data, status = 200) => res.writeHead(status, { 'Content-type': 'application/json' }).end(JSON.stringify(data));
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://127.0.0.1');
    const p = url.pathname;
    if (p === '/runtime-config.js') {
      const config = { production: true, tenantSlug: tenant.slug, supabasePublishableKey: 'fixture-key', selfHosted: true };
      return res.writeHead(200, { 'Content-type': 'text/javascript' }).end('window.STORES_CONFIG=' + JSON.stringify(config));
    }
    if (p === '/auth/v1/signup') return json(res, session);
    if (p === '/auth/v1/user') return json(res, user);
    if (p === '/functions/v1/create-order' && req.method === 'POST') {
      let body = '';
      for await (const bytes of req) body += bytes;
      requests.push(JSON.parse(body));
      return json(res, requests.length === 1 ? { ok: true } : rec, 201);
    }
    if (p === '/rest/v1/tenants') return json(res, tenant);
    if (p === '/rest/v1/store_locations') return json(res, [store]);
    if (p === '/rest/v1/products') return json(res, [product]);
    if (p === '/rest/v1/orders') {
      lookups.push(url.searchParams);
      const first = requests[0];
      if (!first || lookupPending) return json(res, null);
      return json(res, { ...rec, delivery_address: first.delivery_address,
        order_items: first.lines.map(line => ({ name: line.name, quantity: line.quantity })) });
    }
    if (p === '/rest/v1/profiles') return json(res, null);
    if (p.startsWith('/rest/')) return json(res, []);
    const f = resolve(assets, extname(p) ? '.' + p : 'index.html');
    if (!f.startsWith(assets + sep)) return res.writeHead(404).end();
    const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
      '.woff2': 'font/woff2' }[extname(f)] ?? 'application/octet-stream';
    const file = await readFile(f);
    res.writeHead(200, { 'Content-type': type }).end(file);
  } catch { res.writeHead(404).end(); }
});
await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok));
let browser;
try {
  const origin = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({ args: ['--no-sandbox'], ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  for (const scenario of ['same', 'edited', 'reloaded']) {
    requests.length = 0;
    lookups.length = 0;
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(12000);
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await page.goto(origin);
    await page.getByRole('heading', { name: product.name }).waitFor();
    await page.getByRole('button', { name: 'Agregar', exact: true }).click();
    await page.getByRole('button', { name: /Ver pedido/ }).click();
    await page.getByRole('button', { name: /Continuar como invitado/ }).click();
    await page.locator('#checkout-name').fill('Cliente ficticio');
    await page.locator('#checkout-phone').fill('+12025550102');
    await page.locator('#checkout-address').fill('Dirección original');
    await page.getByRole('button', { name: 'Confirmar pedido' }).click();
    await page.getByText(/No pudimos confirmar tu pedido/).waitFor();
    assert.equal(await page.getByRole('heading', { name: 'Pedido creado' }).count(), 0);
    assert.equal(await page.locator('#checkout-name').inputValue(), 'Cliente ficticio');
    await page.locator('.cart-item').getByText(product.name, { exact: true }).waitFor();

    if (scenario === 'same') {
      await page.getByRole('button', { name: 'Comprobar mi pedido' }).click();
      await page.getByRole('heading', { name: 'Pedido creado' }).waitFor();
      assert.equal(requests.length, 2);
      assert.ok(requests[0].idempotency_key);
      assert.equal(requests[0].idempotency_key, requests[1].idempotency_key);
      assert.deepEqual(requests[0], requests[1]);
    } else {
      await page.locator('#checkout-address').fill('Dirección editada');
      await page.getByRole('button', { name: /Añadir una unidad/ }).click();
      if (scenario === 'reloaded') await page.reload();
      const check = page.getByRole('button', { name: 'Comprobar mi pedido' });
      lookupPending = true;
      await check.click();
      await page.getByText(/Todavía no podemos confirmar/).waitFor();
      assert.equal(requests.length, 1);
      lookupPending = false;
      await check.click();
      await page.getByRole('heading', { name: 'Encontramos tu pedido anterior' }).waitFor();
      await page.getByText('Dirección original', { exact: true }).waitFor();
      await page.getByText('1 × ' + product.name, { exact: true }).waitFor();
      assert.equal(requests.length, 1, 'No se reenvía un pedido editado');
      assert.equal(lookups.at(-1).get('customer_id'), 'eq.' + user.id);
      assert.equal(lookups.at(-1).get('tenant_id'), 'eq.' + tenant.id);
      assert.equal(lookups.at(-1).get('idempotency_key'), 'eq.' + requests[0].idempotency_key);
    }
    assert.equal(await page.locator('.order-code').innerText(), rec.code);
    assert.equal(await page.getByRole('link', { name: /Seguir pedido/ }).getAttribute('href'), '/track/' + rec.code);
    if (scenario !== 'same') {
      await page.getByRole('link', { name: 'Volver a la tienda' }).last().click();
      await page.getByText('2 productos').first().waitFor();
    }
    console.log('OK: ' + scenario);
    await page.context().close();
  }
} finally {
  await browser?.close();
  await new Promise(resolveClose => server.close(resolveClose));
}
