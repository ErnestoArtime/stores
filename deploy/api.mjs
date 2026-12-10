import http from 'node:http';
import { randomBytes } from 'node:crypto';

const json = (res, status, body) => {
  res.writeHead(status, {'Content-Type':'application/json', 'Cache-Control':'no-store'});
  res.end(JSON.stringify(body));
};
const routes = new Map([
  ['/functions/v1/create-order', ['place_order', 'payload']],
  ['/functions/v1/process-product-import', ['import_products', 'payload']]
]);
const timeout = () => AbortSignal.timeout(15000);
http.createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://local').pathname;
    if (path === '/runtime-config.js') {
      res.writeHead(200, {'Content-Type':'application/javascript', 'Cache-Control':'no-store'});
      res.end(`window.STORES_CONFIG=${JSON.stringify({production:true, tenantSlug:process.env.TENANT_SLUG, supabasePublishableKey:process.env.ANON_KEY, selfHosted:true, smtpConfigured:process.env.SMTP_CONFIGURED === 'true'})};`);
      return;
    }
    if (path === '/healthz') {
      const checks = await Promise.all([
        fetch('http://auth:9999/health', {signal:timeout()}),
        fetch('http://rest:3000/', {headers:{apikey:process.env.ANON_KEY},signal:timeout()})
      ]);
      return json(res, checks.every(r=>r.ok)?200:503, {status:checks.every(r=>r.ok)?'ok':'degraded'});
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {'Access-Control-Allow-Methods':'POST,OPTIONS','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info'});
      return res.end();
    }
    if (req.method !== 'POST' || (!routes.has(path) && !['/functions/v1/manage-staff','/functions/v1/manage-agency'].includes(path))) return json(res,404,{error:'Ruta no disponible'});
    const authorization = req.headers.authorization ?? '';
    if (!authorization.startsWith('Bearer ')) return json(res,401,{error:'Sesion requerida'});
    const auth = await fetch('http://auth:9999/user',{headers:{Authorization:authorization,apikey:process.env.ANON_KEY},signal:timeout()});
    if (!auth.ok) return json(res,401,{error:'Sesion invalida o vencida'});
    let raw = '';
    for await (const chunk of req) {
      raw += chunk;
      if (Buffer.byteLength(raw)>1024*1024) return json(res,413,{error:'Solicitud demasiado grande'});
    }
    let body;
    try { body=JSON.parse(raw); } catch { return json(res,400,{error:'JSON invalido'}); }
    if(!body || typeof body !== 'object' || Array.isArray(body)) return json(res,400,{error:'La solicitud debe ser un objeto JSON.'});
    if(path === '/functions/v1/manage-agency') {
      const user=await auth.json();
      const permitted=await fetch(`http://rest:3000/superadmins?id=eq.${encodeURIComponent(user.id)}&select=id`,{headers:{Authorization:authorization},signal:timeout()});
      const matches=await permitted.json();
      if(!Array.isArray(matches)||!matches.length)return json(res,403,{error:'Acceso de plataforma requerido.'});
      if(typeof body.email!=='string'||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email))return json(res,400,{error:'Correo del propietario invalido.'});
      const password=randomBytes(18).toString('base64url');
      const created=await fetch('http://auth:9999/admin/users',{method:'POST',headers:{Authorization:`Bearer ${process.env.SERVICE_ROLE_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({email:body.email,password,email_confirm:true}),signal:timeout()});
      const account=await created.json();
      if(!created.ok)return json(res,400,{error:'El correo ya existe o no es valido.'});
      const result=await fetch('http://rest:3000/rpc/provision_agency',{method:'POST',headers:{Authorization:authorization,'Content-Type':'application/json'},body:JSON.stringify({p_owner:account.id,p_name:body.name,p_legal_name:body.legalName,p_slug:body.slug,p_plan:body.plan,p_currency:body.currency}),signal:timeout()});
      const data=await result.json();
      if(!result.ok){
        await fetch(`http://auth:9999/admin/users/${account.id}`,{method:'DELETE',headers:{Authorization:`Bearer ${process.env.SERVICE_ROLE_KEY}`},signal:timeout()});
        return json(res,400,{error:data.message||'No se pudo crear la agencia.'});
      }
      return json(res,201,{tenantId:data,email:body.email,password,slug:body.slug});
    }
    if(path === '/functions/v1/manage-staff') {
      const user=await auth.json();
      const profileResponse=await fetch(`http://rest:3000/profiles?id=eq.${encodeURIComponent(user.id)}&select=tenant_id,role,active`,{headers:{Authorization:authorization},signal:timeout()});
      const profiles=await profileResponse.json();
      const profile=profiles[0];
      if(!profile?.active || profile.role !== 'owner') return json(res,403,{error:'Solo el propietario puede dar acceso al equipo.'});
      const {email,fullName,role}=body;
      if(typeof email!=='string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof fullName!=='string' || fullName.trim().length<2 || !['manager','catalog','dispatch','viewer'].includes(role)) return json(res,400,{error:'Nombre, correo o rol invalido.'});
      const password=randomBytes(18).toString('base64url');
      const created=await fetch('http://auth:9999/admin/users',{method:'POST',headers:{Authorization:`Bearer ${process.env.SERVICE_ROLE_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({email,password,email_confirm:true}),signal:timeout()});
      const account=await created.json();
      if(!created.ok) return json(res,400,{error:'No se pudo crear la cuenta. El correo puede estar registrado.'});
      const inserted=await fetch('http://rest:3000/profiles',{method:'POST',headers:{Authorization:authorization,'Content-Type':'application/json'},body:JSON.stringify({id:account.id,tenant_id:profile.tenant_id,full_name:fullName.trim(),email,role}),signal:timeout()});
      if(!inserted.ok) {
        const problem=await inserted.json();
        await fetch(`http://auth:9999/admin/users/${account.id}`,{method:'DELETE',headers:{Authorization:`Bearer ${process.env.SERVICE_ROLE_KEY}`},signal:timeout()});
        return json(res,400,{error:problem.message || 'No se pudo agregar el miembro.'});
      }
      return json(res,201,{email,password,message:'Comparte este acceso por un canal privado. La contrasena se muestra una sola vez.'});
    }
    const [rpc,arg] = routes.get(path);
    const response = await fetch(`http://rest:3000/rpc/${rpc}`,{
      method:'POST',headers:{Authorization:authorization,'Content-Type':'application/json'},
      body:JSON.stringify({[arg]:body}),signal:timeout()
    });
    const data=await response.json();
    if (!response.ok) return json(res,response.status===401||response.status===403?response.status:400,{error:data.message ?? 'No se pudo procesar la solicitud'});
    json(res,path.endsWith('create-order')?201:200,data);
  } catch (error) {
    console.error(JSON.stringify({event:'request_failed',message:error.message}));
    json(res,503,{error:'Servicio temporalmente no disponible. Reintenta en unos instantes.'});
  }
}).listen(8080,'0.0.0.0');
