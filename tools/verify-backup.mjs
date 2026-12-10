import {spawnSync} from 'node:child_process';
import {readdirSync,readFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
const args=['compose','--env-file','deploy/.env','-f','deploy/compose.yaml','exec','-T','db'];
const run=(command,input)=>{
  const result=spawnSync('docker',[...args,...command],{input,encoding:input instanceof Buffer?undefined:'utf8',maxBuffer:100*1024*1024});
  if(result.status!==0)throw new Error(result.stderr?.toString()||'Fallo la comprobacion de backup');return result.stdout.toString();
};
const backup=spawnSync(process.execPath,['tools/vps.mjs','backup'],{stdio:'inherit'});assert.equal(backup.status,0);
const latest=readdirSync('deploy/backups').filter(file=>file.endsWith('.dump')).sort().at(-1);assert.ok(latest);
const database=`stores_restore_check_${randomBytes(5).toString('hex')}`;
run(['createdb','-U','postgres','-T','template0',database]);
try{
  run(['pg_restore','-U','postgres','-d',database,'--exit-on-error','--no-owner','--no-privileges'],readFileSync(`deploy/backups/${latest}`));
  const counts=run(['psql','-U','postgres','-d',database,'-At','-c',"select json_build_object('tenants',(select count(*) from public.tenants),'orders',(select count(*) from public.orders),'products',(select count(*) from public.products));"]);
  const data=JSON.parse(counts.trim());assert.ok(data.tenants>0);assert.ok(data.products>0);assert.ok(data.orders>0);
  const archive=`deploy/backups/${latest.replace('.dump','-storage.tar.gz')}`;
  const tar=spawnSync('tar',['tzf',archive],{encoding:'utf8'});assert.equal(tar.status,0);assert.ok(tar.stdout.includes('.png'));
  console.log(JSON.stringify({status:'restore_verified',counts:data,backup:latest,storageArchiveValid:true}));
}finally{
  // The only database dropped is the randomly named disposable copy above.
  run(['dropdb','-U','postgres',database]);
}
