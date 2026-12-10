import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const origin = process.env.STOREFRONT_URL || 'http://127.0.0.1:8102';
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'], ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
try {
  const page = await browser.newPage();
  if (process.env.PREVIEW_DIR) {
    const root = path.resolve(process.env.PREVIEW_DIR);
    await page.route(`${origin}/**`, async route => {
      const url = new URL(route.request().url());
      if (/^\/(runtime-config\.js|auth\/|rest\/|storage\/|functions\/)/.test(url.pathname)) return route.continue();
      const file = path.resolve(root, `.${url.pathname === '/' ? '/index.html' : url.pathname}`);
      if (!file.startsWith(root + path.sep) || !existsSync(file)) return route.continue();
      const type = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }[path.extname(file)] || 'application/octet-stream';
      await route.fulfill({ status: 200, contentType: type, body: readFileSync(file) });
    });
  }
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin);
  await page.getByRole('heading', { name: 'Producto de demostracion', exact: true }).waitFor();
  for (const width of [320, 375, 414, 768, 1440]) {
    await page.setViewportSize({ width, height: 740 });
    await page.locator('stores-home ion-content').evaluate(async content => {
      const scroll = await content.getScrollElement();
      scroll.scrollTop = scroll.scrollHeight;
    });
    const content = await page.locator('stores-home ion-content').boundingBox();
    const footer = await page.locator('stores-home .checkout').boundingBox();
    const zone = await page.locator('.zones article').last().boundingBox();
    assert.ok(content && footer && zone);
    assert.ok(content.y + content.height <= footer.y + 1, `El pedido rapido invade el contenido a ${width}px`);
    assert.ok(zone.y + zone.height <= footer.y + 1, `La ultima zona queda tapada a ${width}px`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, `Desbordamiento a ${width}px`);
    const button = page.locator('.checkout button');
    const lines = await button.evaluate(element => {
      const node = [...element.childNodes].find(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
      if (!node) return 0;
      const range = document.createRange();
      range.selectNodeContents(node);
      return new Set([...range.getClientRects()].filter(rect => rect.width > 0).map(rect => Math.round(rect.y))).size;
    });
    assert.equal(lines, 1, `Boton de compra partido en dos lineas a ${width}px`);
    console.log(`OK ${width}px: contenido y ultima zona por encima del pedido rapido`);
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
