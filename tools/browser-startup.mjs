import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const store = process.env.STOREFRONT_URL || 'http://127.0.0.1:8102';
const admin = process.env.ADMIN_URL || 'http://127.0.0.1:8103';
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'], ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
try {
  for (const [origin, title, ready] of [[store, 'Abriendo la tienda…', 'Producto de demostracion'], [admin, 'Abriendo administración…', 'Correo electronico']]) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    await page.route(/\/main-[^/]+\.js$/, async route => { await gate; await route.continue(); });
    await page.goto(origin, { waitUntil: 'commit' });
    try {
      await page.getByRole('heading', { name: title, exact: true }).waitFor({ timeout: 10000 });
      assert.ok(await page.getByRole('link', { name: 'Volver a intentar' }).isVisible());
    } finally { release(); }
    await page.getByText(ready, { exact: true }).first().waitFor({ timeout: 30000 });
    assert.equal(await page.locator('#stores-boot-status').count(), 0);
    console.log(`OK pantalla de carga visible antes de JavaScript y arranque correcto: ${origin}`);
    await context.close();
  }
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.addInitScript(() => localStorage.setItem('stores-startup-preserve-check', 'conservar'));
  await page.route('**/rest/v1/tenants?*', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'Simulated startup outage' }) }));
  await page.goto(store);
  await page.getByRole('heading', { name: 'No se pudo abrir la página', exact: true }).waitFor();
  assert.ok(await page.getByRole('link', { name: 'Volver a intentar' }).isVisible());
  assert.equal(await page.evaluate(() => localStorage.getItem('stores-startup-preserve-check')), 'conservar');
  await page.unrouteAll();
  await page.getByRole('link', { name: 'Volver a intentar' }).click();
  await page.getByRole('heading', { name: 'Producto de demostracion', exact: true }).waitFor();
  console.log('OK fallo de datos visible, reintento recuperado y almacenamiento conservado');
  await context.close();
} finally { await browser.close(); }
