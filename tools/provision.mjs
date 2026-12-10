import { createClient } from '@supabase/supabase-js';
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const env=Object.fromEntries(readFileSync(new URL('../deploy/.env',import.meta.url),'utf8').split('\n').filter(Boolean).map(l=>{const i=l.indexOf('=');return[l.slice(0,i),l.slice(i+1)];}));
const path=new URL('../deploy/operator-credentials.json',import.meta.url);
const admin=createClient('http://127.0.0.1:8140',env.SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const credentials=existsSync(path)?JSON.parse(readFileSync(path,'utf8')):{};
for(const [role,email] of [['platform','platform@stores.local'],['owner','owner@stores.local']]) {
  if(credentials[role]) continue;
  const password=randomBytes(20).toString('base64url');
  const {data,error}=await admin.auth.admin.createUser({email,password,email_confirm:true});
  if(error) throw error;
  credentials[role]={email,password,id:data.user.id};
  writeFileSync(path,JSON.stringify(credentials,null,2),{mode:0o600});
}
const platformId=credentials.platform.id;
if(!/^[a-f0-9-]{36}$/.test(platformId)) throw new Error('UUID invalido');
const sql=spawnSync('docker',['compose','--env-file','deploy/.env','-f','deploy/compose.yaml','exec','-T','db','psql','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'],{
  input:`insert into public.superadmins(id) values('${platformId}') on conflict do nothing;`,encoding:'utf8'});
if(sql.status) throw new Error(sql.stderr);
const owner=createClient('http://127.0.0.1:8140',env.ANON_KEY,{auth:{persistSession:false}});
const signed=await owner.auth.signInWithPassword(credentials.owner);if(signed.error) throw signed.error;
let {data:tenant}=await admin.from('tenants').select('*').eq('slug',env.TENANT_SLUG).maybeSingle();
if(!tenant) {
  const created=await owner.rpc('create_new_tenant',{p_name:'Agencia piloto',p_legal_name:'Agencia piloto',p_slug:env.TENANT_SLUG,p_plan:'enterprise',p_currency:'CUP'});
  if(created.error) throw created.error;
  const result=await admin.from('tenants').select('*').eq('id',created.data).single();tenant=result.data;
}
const platform=createClient('http://127.0.0.1:8140',env.ANON_KEY,{auth:{persistSession:false}});
const signedPlatform=await platform.auth.signInWithPassword(credentials.platform);if(signedPlatform.error) throw signedPlatform.error;
if(!credentials.provisioned) {
  const plan=await platform.rpc('set_tenant_subscription',{p_tenant:tenant.id,p_plan:'enterprise',p_status:'active'});if(plan.error) throw plan.error;
  credentials.provisioned=true;
}
credentials.tenantId=tenant.id;
writeFileSync(path,JSON.stringify(credentials,null,2),{mode:0o600});
console.log('Agencia piloto y accesos creados. Credenciales privadas: deploy/operator-credentials.json (0600).');
