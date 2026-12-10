// Installs sample imagery only in the explicitly named pilot agency.
// Does not create products/stores or change prices, quantities or permissions.
import { createClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const env = Object.fromEntries(readFileSync('deploy/.env', 'utf8').split('\n').filter(line => line && !line.startsWith('#')).map(line => {
  const separator = line.indexOf('=');
  return [line.slice(0, separator), line.slice(separator + 1)];
}));
const base = 'http://127.0.0.1:8140';
const client = createClient(base, env.SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const checked = result => { if (result.error) throw new Error(result.error.message); return result.data; };
const tenant = checked(await client.from('tenants').select('id,slug,hero_image_url').eq('slug', 'demo-market').single());
const product = checked(await client.from('products').select('id,name,image_url').eq('tenant_id', tenant.id).eq('name', 'Producto de demostracion').single());
const store = checked(await client.from('store_locations').select('id,name,cover_url').eq('tenant_id', tenant.id).eq('name', 'Sucursal piloto').single());
const assets = [['product', 'product-essentials-v1.webp'], ['store', 'grocery-store-v1.webp']].map(([kind, name]) => {
  const bytes = readFileSync(`assets/demo/${name}`);
  const hash = createHash('sha256').update(bytes).digest('hex');
  const path = `${tenant.id}/demo/${hash.slice(0, 12)}-${name}`;
  return { kind, name, bytes, hash, path, url: `/storage/v1/object/public/products/${path}` };
});
if (!process.argv.includes('--apply')) {
  console.log(JSON.stringify({ tenant: tenant.slug, product: product.name, store: store.name, assets: assets.map(({ name, bytes }) => ({ name, bytes: bytes.length })), mode: 'dry-run; add --apply to install' }, null, 2));
  process.exit(0);
}

writeFileSync(`deploy/verification-demo-images-before-${Date.now()}.json`, JSON.stringify({ at: new Date().toISOString(), tenant, product, store }, null, 2), { mode: 0o600, flag: 'wx' });
for (const asset of assets) {
  const existing = await fetch(base + asset.url, { signal: AbortSignal.timeout(15000) });
  if (existing.ok) {
    const hash = createHash('sha256').update(Buffer.from(await existing.arrayBuffer())).digest('hex');
    if (hash !== asset.hash) throw new Error('Existing sample image differs; refusing overwrite');
  } else {
    if (existing.status !== 404 && existing.status !== 400) throw new Error(`Storage returned ${existing.status}`);
    checked(await client.storage.from('products').upload(asset.path, asset.bytes, { contentType: 'image/webp', cacheControl: '31536000', upsert: false }));
  }
}
const literal = value => value == null ? 'NULL' : `'${String(value).replaceAll("'", "''")}'`;
const productUrl = assets.find(asset => asset.kind === 'product').url;
const storeUrl = assets.find(asset => asset.kind === 'store').url;
const sql = `begin;
do $install_demo$
begin
  update public.products set image_url=${literal(productUrl)} where id=${literal(product.id)} and tenant_id=${literal(tenant.id)} and image_url is not distinct from ${literal(product.image_url)};
  if not found then raise exception 'Product changed concurrently; nothing was overwritten'; end if;
  update public.store_locations set cover_url=${literal(storeUrl)} where id=${literal(store.id)} and tenant_id=${literal(tenant.id)} and cover_url is not distinct from ${literal(store.cover_url)};
  if not found then raise exception 'Store changed concurrently; nothing was overwritten'; end if;
  ${tenant.hero_image_url ? '' : `update public.tenants set hero_image_url=${literal(storeUrl)} where id=${literal(tenant.id)} and hero_image_url is not distinct from ${literal(tenant.hero_image_url)}; if not found then raise exception 'Banner changed concurrently'; end if;`}
end $install_demo$;
commit;`;
const result = spawnSync('docker', ['compose', '--env-file', 'deploy/.env', '-f', 'deploy/compose.yaml', 'exec', '-T', 'db', 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' });
if (result.status !== 0) throw new Error(result.stderr || 'Database update failed');
console.log(JSON.stringify({ status: 'installed', tenant: tenant.slug, productUrl, storeUrl, bannerAdded: !tenant.hero_image_url, assets: assets.map(({ name, bytes }) => ({ name, bytes: bytes.length })) }, null, 2));
