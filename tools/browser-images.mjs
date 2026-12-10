import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const store = process.env.STOREFRONT_URL || 'http://127.0.0.1:8102';
const admin = process.env.ADMIN_URL || 'http://127.0.0.1:8103';
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'], ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
context.setDefaultTimeout(15000);
const page = await context.newPage();
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const ready = () => page.getByRole('heading', { name: 'Producto de demostracion', exact: true }).waitFor();
const checkImages = async label => {
  // Ionic retains previous pages in the DOM, hidden behind the active page.
  const selector = new URL(page.url()).pathname === '/checkout' ? 'stores-checkout img' : 'img';
  const images = page.locator(`${selector}:visible`);
  assert.ok(await images.count() > 0, `${label}: no hay imagenes para comprobar`);
  for (const image of await images.all()) {
    await image.scrollIntoViewIfNeeded();
    await image.evaluate(async img => { try { await img.decode(); } catch { /* Angular may be replacing the failed URL. */ } });
  }
  await page.waitForFunction(selector => [...document.querySelectorAll(selector)].filter(img => img.getClientRects().length > 0).every(img => img.complete && img.naturalWidth > 1 && img.naturalHeight > 1), selector);
  console.log(`OK imagenes visibles sin roturas: ${label}`);
};

try {
  await page.goto(store);
  await ready();
  await checkImages('tienda publica y fotografias de demostracion');
  const key = await page.evaluate(() => window.STORES_CONFIG.supabasePublishableKey);
  const catalog = await page.request.get(`${store}/rest/v1/products?select=id,name,image_url&status=eq.active`, { headers: { apikey: key } });
  assert.equal(catalog.status(), 200);
  const products = await catalog.json();
  const demo = products.find(product => product.name === 'Producto de demostracion');
  assert.ok(demo?.image_url);
  const file = new URL(new URL(demo.image_url, store).pathname, store).href;
  const original = await page.request.get(file);
  assert.equal(original.status(), 200, 'Fotografia original accesible desde Storage');
  assert.match(original.headers()['content-type'], /^image\//);
  console.log('OK archivo original de Storage accesible desde el dominio publico');

  const pattern = '**/storage/v1/object/public/products/**';
  await page.route(pattern, route => route.fulfill({ status: 404, body: 'Simulated missing image' }));
  await page.reload(); await ready();
  await page.locator('img[alt="Producto de demostracion"][data-image-fallback=true]').waitFor();
  await checkImages('archivo inexistente: sustituto local sin bucle');
  await page.unroute(pattern);

  await page.route(pattern, route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="640" height="480" fill="#0f766e"/></svg>' }));
  await page.reload(); await ready();
  await checkImages('foto valida: se conserva la imagen y no se sustituye');
  const productImage = page.locator('img[alt="Producto de demostracion"]');
  assert.equal(await productImage.getAttribute('data-image-fallback'), null);
  assert.equal(new URL(await productImage.getAttribute('src'), store).origin, new URL(store).origin);
  await page.unroute(pattern);

  // Reproduce carts saved before local URLs were normalized, without placing an order.
  await page.reload(); await ready();
  await page.getByRole('button', { name: 'Agregar', exact: true }).first().click();
  await page.evaluate(() => {
    const items = JSON.parse(localStorage.getItem('stores_cart_v1'));
    const image = items[0].product.imageUrl;
    items[0].product.imageUrl = `http://127.0.0.1:8103${new URL(image, location.origin).pathname}`;
    localStorage.setItem('stores_cart_v1', JSON.stringify(items));
  });
  await page.reload(); await ready();
  await page.getByRole('button', { name: /Ver pedido/ }).click();
  await page.waitForURL('**/login?returnUrl=%2Fcheckout');
  const accounts = JSON.parse(readFileSync(new URL('../deploy/verification-accounts.json', import.meta.url), 'utf8'));
  await page.locator('ion-input[name=email] input').fill(accounts.customer.email);
  await page.locator('ion-input[name=password] input').fill(accounts.customer.password);
  await page.getByRole('button', { name: 'Iniciar sesion', exact: true }).click();
  await page.waitForURL('**/checkout');
  await page.getByRole('heading', { name: 'Resumen del pedido', exact: true }).waitFor();
  await checkImages('checkout con una imagen local antigua guardada en el carrito');

  const credentials = JSON.parse(readFileSync(new URL('../deploy/operator-credentials.json', import.meta.url), 'utf8'));
  await page.goto(`${admin}/login`);
  await page.locator('#email').fill(credentials.owner.email);
  await page.locator('#password').fill(credentials.owner.password);
  await page.getByRole('button', { name: 'Iniciar sesion', exact: true }).click();
  await page.waitForURL('**/dashboard');
  for (const route of ['/dashboard', '/stores', '/catalog/products', '/inventory']) {
    await page.goto(`${admin}${route}`);
    await page.locator('stores-admin-shell h1').waitFor();
    await checkImages(`panel ${route}`);
  }
  assert.deepEqual(errors, []);
  console.log('OK revision de imagenes completada sin modificar el catalogo ni crear pedidos');
} finally { await browser.close(); }
