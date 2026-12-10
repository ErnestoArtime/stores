import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

export async function attachPreview(page, origin) {
  if (!process.env.PREVIEW_DIR) return;
  const root = path.resolve(process.env.PREVIEW_DIR);
  await page.route(`${origin}/**`, async route => {
    const url = new URL(route.request().url());
    if (/^\/(runtime-config\.js|auth\/|rest\/|storage\/|functions\/)/.test(url.pathname)) return route.continue();
    let file = path.resolve(root, `.${url.pathname === '/' ? '/index.html' : url.pathname}`);
    if (!file.startsWith(root + path.sep)) return route.abort();
    if (!path.extname(file)) file = path.join(root, 'index.html');
    if (!existsSync(file) || !statSync(file).isFile()) return route.continue();
    const type = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }[path.extname(file)] || 'application/octet-stream';
    await route.fulfill({ status: 200, contentType: type, body: readFileSync(file) });
  });
}
