// Publish an already verified build without removing assets used by open tabs.
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const source = path.resolve('dist/previews/storefront-urban/browser');
const target = path.resolve('dist/apps/storefront/browser');
if (!existsSync(path.join(source, 'index.html')) || !existsSync(path.join(target, 'index.html'))) throw new Error('Build source or current storefront missing');
const previous = readFileSync(path.join(target, 'index.html'));
mkdirSync('deploy/backups', { recursive: true, mode: 0o700 });
writeFileSync(`deploy/backups/storefront-index-before-urban-${Date.now()}.html`, previous, { mode: 0o600, flag: 'wx' });
cpSync(source, target, { recursive: true, force: false, errorOnExist: false, filter: file => path.resolve(file) !== path.join(source, 'index.html') });
const pending = path.join(target, `index.html.release-${Date.now()}`);
writeFileSync(pending, readFileSync(path.join(source, 'index.html')), { mode: 0o644, flag: 'wx' });
renameSync(pending, path.join(target, 'index.html'));
console.log('Storefront publicado: indice actualizado atomicamente; recursos anteriores conservados.');
