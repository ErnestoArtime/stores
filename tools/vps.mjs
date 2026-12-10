import { randomBytes, createHmac } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const envPath=path.join(root,'deploy/.env');
const compose=['compose','--env-file',envPath,'-f',path.join(root,'deploy/compose.yaml')];
const run=(args,input)=>{
  const result=spawnSync('docker',[...compose,...args],{cwd:root,input,encoding:'utf8',stdio:input?['pipe','pipe','pipe']:'inherit'});
  if(result.status!==0) { if(input) console.error(result.stderr); throw new Error(`Docker ${args[0]} fallo (${result.status})`); }
  return result.stdout;
};
const readEnv=()=>Object.fromEntries(readFileSync(envPath,'utf8').split('\n').filter(l=>l&&!l.startsWith('#')).map(l=>{const i=l.indexOf('=');return[l.slice(0,i),l.slice(i+1)];}));
const sql=(source)=>run(['exec','-T','db','psql','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'],source);
const cmd=process.argv[2];
if(cmd==='init') {
  if(existsSync(envPath)) {
    const current=readEnv();
    const additions=[['BACKUP_UID',process.getuid?.()??1000],['BACKUP_GID',process.getgid?.()??1000]].filter(([key])=>!current[key]);
    if(additions.length)writeFileSync(envPath,readFileSync(envPath,'utf8').trimEnd()+'\n'+additions.map(([key,value])=>`${key}=${value}`).join('\n')+'\n',{mode:0o600});
    console.log('Configuracion existente conservada; propietario de backups comprobado.'); process.exit(0);
  }
  const secret=randomBytes(40).toString('hex');
  const jwt=role=>{
    const head=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url');
    const payload=Buffer.from(JSON.stringify({role,iss:'supabase',iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+10*365*86400})).toString('base64url');
    return `${head}.${payload}.${createHmac('sha256',secret).update(`${head}.${payload}`).digest('base64url')}`;
  };
  writeFileSync(envPath,`POSTGRES_PASSWORD=${randomBytes(32).toString('hex')}\nJWT_SECRET=${secret}\nANON_KEY=${jwt('anon')}\nSERVICE_ROLE_KEY=${jwt('service_role')}\nPUBLIC_URL=http://localhost:8102\nTENANT_SLUG=demo-market\nSMTP_CONFIGURED=false\n`,{mode:0o600,flag:'wx'});
  writeFileSync(envPath,readFileSync(envPath,'utf8')+`BACKUP_UID=${process.getuid?.()??1000}\nBACKUP_GID=${process.getgid?.()??1000}\n`,{mode:0o600});
  console.log('Secretos locales generados en deploy/.env (permisos 0600).');
} else if(cmd==='migrate') {
  sql('create table if not exists public.stores_migrations(name text primary key, applied_at timestamptz not null default now()); revoke all on public.stores_migrations from public,anon,authenticated; alter table public.stores_migrations enable row level security;');
  for(const name of readdirSync(path.join(root,'supabase/migrations')).filter(n=>n.endsWith('.sql')).sort()) {
    const existing=sql(`select count(*) from public.stores_migrations where name='${name}';`);
    if(/\n\s*1\s*\n/.test(existing)) continue;
    console.log(`Aplicando ${name}`);
    sql(`begin;\n${readFileSync(path.join(root,'supabase/migrations',name),'utf8')}\ninsert into public.stores_migrations(name) values('${name}');\ncommit;`);
  }
} else if(cmd==='backup') {
  const target=path.join(root,'deploy/backups');mkdirSync(target,{recursive:true,mode:0o700});
  const stamp=new Date().toISOString().replace(/[:.]/g,'-');
  const result=spawnSync('docker',[...compose,'exec','-T','db','pg_dump','-U','postgres','-d','postgres','-Fc'],{maxBuffer:100*1024*1024});
  if(result.status!==0) throw new Error('Fallo pg_dump');
  writeFileSync(path.join(target,`${stamp}.dump`),result.stdout,{mode:0o600});
  const storage=spawnSync('docker',[...compose,'exec','-T','storage','tar','czf','-','-C','/var/lib/storage','.'],{maxBuffer:100*1024*1024});
  if(storage.status!==0) throw new Error('Fallo backup de imagenes');
  writeFileSync(path.join(target,`${stamp}-storage.tar.gz`),storage.stdout,{mode:0o600});
  console.log(`Backup de base de datos e imagenes: deploy/backups/${stamp}`);
} else if(cmd==='web') {
  const result=spawnSync('docker',['compose','-p','project-apps','-f','/home/ernesto/apps/project-apps/compose.yaml','-f',path.join(root,'deploy/existing-web.override.yaml'),'up','-d','--no-deps','store','store-admin'],{cwd:root,stdio:'inherit'});
  if(result.status)throw new Error('Fallo el despliegue de las aplicaciones web');
} else if(['up','down','ps','logs'].includes(cmd)) {
  run(cmd==='up'?['up','-d']:cmd==='logs'?['logs','--tail','80']: [cmd]);
} else { throw new Error('Uso: node tools/vps.mjs init|up|migrate|backup|ps|logs|down'); }
