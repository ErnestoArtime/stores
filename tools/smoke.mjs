// Real HTTP integration checks against the isolated Stores stack. Test agencies
// have their own users and do not touch the pilot agency's catalog or orders.
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync,writeFileSync,existsSync } from 'node:fs';
const base='http://127.0.0.1:8140';
const env=Object.fromEntries(readFileSync(new URL('../deploy/.env',import.meta.url),'utf8').split('\n').filter(Boolean).map(l=>{const i=l.indexOf('=');return[l.slice(0,i),l.slice(i+1)];}));
const operator=JSON.parse(readFileSync(new URL('../deploy/operator-credentials.json',import.meta.url),'utf8'));
const admin=createClient(base,env.SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const authFile=new URL('../deploy/verification-accounts.json',import.meta.url);
const accounts=existsSync(authFile)?JSON.parse(readFileSync(authFile,'utf8')):{};
const persist=()=>writeFileSync(authFile,JSON.stringify(accounts,null,2),{mode:0o600});
const check=(result)=>{if(result.error)throw new Error(result.error.message);return result.data;};
const login=async account=>{const c=createClient(base,env.ANON_KEY,{auth:{persistSession:false,autoRefreshToken:false}});check(await c.auth.signInWithPassword(account));return c;};
for(const key of ['agency-a','agency-b','customer']){
  if(accounts[key])continue;
  const account={email:`verification-${key}@stores.local`,password:randomBytes(20).toString('base64url')};
  const result=check(await admin.auth.admin.createUser({...account,email_confirm:true}));accounts[key]={...account,id:result.user.id};persist();
}
const platform=await login(operator.platform);
const a=await login(accounts['agency-a']);const b=await login(accounts['agency-b']);const customer=await login(accounts.customer);
const tenant=async(c,key)=>{
  let {data}=await admin.from('tenants').select('*').eq('slug',`verification-${key}`).maybeSingle();
  if(!data){const id=check(await c.rpc('create_new_tenant',{p_name:`Verificacion ${key}`,p_legal_name:'Pruebas automaticas',p_slug:`verification-${key}`,p_plan:'enterprise',p_currency:'CUP'}));data=check(await admin.from('tenants').select('*').eq('id',id).single());}
  check(await platform.rpc('set_tenant_subscription',{p_tenant:data.id,p_plan:'enterprise',p_status:'active'}));return data;
};
const ta=await tenant(a,'agency-a'),tb=await tenant(b,'agency-b');
const suffix=randomUUID().slice(0,8);
const store=async(c,t)=>{
  const list=check(await c.from('store_locations').select('*').eq('tenant_id',t.id).limit(1));
  if(list.length)return list[0];
  return check(await c.from('store_locations').insert({tenant_id:t.id,name:'Sucursal de verificacion',address:'Direccion de prueba',city:'Habana',municipality:'Plaza',open_now:true}).select().single());
};
const sa=await store(a,ta),sb=await store(b,tb);
const catA=check(await a.from('categories').select('*').eq('tenant_id',ta.id).limit(1))[0];
const catB=check(await b.from('categories').select('*').eq('tenant_id',tb.id).limit(1))[0];
const product=async(c,t,s,cat,stock=20)=>check(await c.from('products').insert({tenant_id:t.id,store_id:s.id,category_id:cat.id,name:`Producto prueba ${suffix}`,sku:`TEST-${suffix}-${stock}`,price:100,stock,status:'active'}).select().single());
const pa=await product(a,ta,sa,catA),pb=await product(b,tb,sb,catB);
const zone=check(await a.from('delivery_zones').insert({tenant_id:ta.id,name:`Zona ${suffix}`,fee:25,eta_minutes:30}).select().single());
const courier=check(await a.from('couriers').insert({tenant_id:ta.id,full_name:`Mensajero ${suffix}`,phone:'+5355551234',active:true}).select().single());
const payload=(p=pa,q=2)=>({tenant_id:ta.id,store_id:sa.id,customer_name:'Cliente de verificacion',customer_phone:'+5355551234',delivery_address:'Direccion de prueba 123',delivery_zone:zone.id,delivery_window:'Coordinar con la tienda',payment_method:'cash',subtotal:0,delivery_fee:0,discount:999999,tip_amount:5,lines:[{productId:p.id,name:'Nombre manipulado',quantity:q,unitPrice:0}],idempotency_key:randomUUID()});
const passed=[];
async function test(name,fn){await fn();passed.push(name);console.log(`OK ${name}`);}
let placed;
try{
  await test('salud de auth y API',async()=>assert.equal((await fetch(`${base}/healthz`)).status,200));
  await test('autenticacion obligatoria en checkout e importacion',async()=>{
    for(const endpoint of ['create-order','process-product-import'])assert.equal((await fetch(`${base}/functions/v1/${endpoint}`,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,401);
  });
  await test('precios, envio y descuento autoritativos',async()=>{
    const body=payload();placed=check(await customer.rpc('place_order',{payload:body}));assert.equal(placed.total,230);
    const lines=check(await customer.from('order_items').select('*').eq('order_id',placed.id));assert.equal(lines[0].unit_price,100);assert.notEqual(lines[0].name,'Nombre manipulado');
    const again=check(await customer.rpc('place_order',{payload:body}));assert.equal(again.id,placed.id);
    assert.equal(check(await a.from('products').select('stock').eq('id',pa.id).single()).stock,18);
  });
  await test('checkout HTTP y mensajes de validacion',async()=>{
    const token=(await customer.auth.getSession()).data.session.access_token;
    const response=await fetch(`${base}/functions/v1/create-order`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({tenant_id:ta.id,store_id:sa.id})});
    assert.equal(response.status,400);assert.match((await response.json()).error,/incompleta/);
  });
  await test('aislamiento de pedidos y perfiles entre agencias',async()=>{
    assert.equal(check(await b.from('orders').select('*').eq('id',placed.id)).length,0);
    assert.equal(check(await b.from('profiles').select('*').eq('tenant_id',ta.id)).length,0);
    const changed=await b.from('orders').update({status:'cancelled'}).eq('id',placed.id).select();assert.equal(check(changed).length,0);
  });
  await test('referencias cruzadas y escritura directa de importes bloqueadas',async()=>{
    const cross=await a.from('products').insert({tenant_id:ta.id,store_id:sb.id,category_id:catA.id,name:'Ajeno',sku:`CROSS-${suffix}`,price:10});assert.ok(cross.error);
    assert.ok((await customer.from('orders').update({subtotal:1}).eq('id',placed.id)).error);
    const foreign=await customer.rpc('place_order',{payload:{...payload(),lines:[{productId:pb.id,quantity:1}]}});assert.ok(foreign.error);
  });
  await test('autoampliacion de planes y modulos bloqueada',async()=>{
    assert.ok((await a.from('tenants').update({limits:{max_products:999999}}).eq('id',ta.id)).error);
    assert.ok((await a.rpc('set_tenant_subscription',{p_tenant:ta.id,p_plan:'enterprise',p_status:'active'})).error);
  });
  await test('stock concurrente: solo se confirma un pedido',async()=>{
    const low=await product(a,ta,sa,catA,2);
    const results=await Promise.all([customer.rpc('place_order',{payload:payload(low,2)}),customer.rpc('place_order',{payload:payload(low,2)})]);
    assert.equal(results.filter(r=>!r.error).length,1);assert.equal(check(await a.from('products').select('stock').eq('id',low.id).single()).stock,0);
    const order=results.find(r=>!r.error).data;check(await a.from('orders').update({status:'cancelled'}).eq('id',order.id));
    assert.equal(check(await a.from('products').select('stock').eq('id',low.id).single()).stock,2);
  });
  await test('cantidades fraccionarias, vacios y cupones invalidos rechazados',async()=>{
    for(const body of [{...payload(),lines:[]},{...payload(),lines:[{productId:pa.id,quantity:1.5}]},{...payload(),coupon_code:'NO-EXISTE'}])assert.ok((await customer.rpc('place_order',{payload:body})).error);
  });
  await test('promocion valida calculada en servidor',async()=>{
    const code=`SMOKE${suffix}`;
    check(await a.from('promotions').insert({tenant_id:ta.id,title:'Prueba 10%',type:'percent',code,value:10,starts_at:new Date(Date.now()-60000).toISOString(),ends_at:new Date(Date.now()+86400000).toISOString(),minimum_order_total:100}));
    const result=check(await customer.rpc('place_order',{payload:{...payload(),coupon_code:code}}));assert.equal(result.total,210);
    check(await a.from('orders').update({status:'cancelled'}).eq('id',result.id));
  });
  await test('ruta, seguimiento y entrega con puntos de fidelidad',async()=>{
    check(await a.from('orders').update({status:'confirmed'}).eq('id',placed.id));
    check(await a.from('orders').update({status:'picking'}).eq('id',placed.id));
    const route=check(await a.rpc('create_delivery_route',{p_tenant:ta.id,p_courier:courier.id,p_zone:'Ruta verificada',p_orders:[placed.id]}));assert.ok(route);
    check(await a.from('orders').update({status:'delivered'}).eq('id',placed.id));
    assert.equal(check(await customer.from('orders').select('status').eq('id',placed.id).single()).status,'delivered');
    const balance=check(await customer.from('loyalty_balances').select('*').eq('tenant_id',ta.id).single());assert.ok(balance.points>=2);
    assert.equal(check(await a.from('delivery_routes').select('completed_at').eq('id',route).single()).completed_at!==null,true);
    assert.ok((await a.from('orders').update({status:'placed'}).eq('id',placed.id)).error);
  });
  await test('importacion autentica atomica y limitada al tenant',async()=>{
    const imported=check(await a.rpc('import_products',{payload:{tenant_id:ta.id,store_id:sa.id,rows:[{sku:`IMPORT-${suffix}`,name:'Producto importado',price:30,stock:8,unit:'unidad'}]}}));assert.equal(imported.imported,1);
    assert.ok((await b.rpc('import_products',{payload:{tenant_id:ta.id,store_id:sa.id,rows:[{sku:'WRONG',name:'Ajeno',price:10,stock:1}]}})).error);
    const count=check(await a.from('products').select('id').eq('tenant_id',ta.id)).length;
    assert.ok((await a.rpc('import_products',{payload:{tenant_id:ta.id,store_id:sa.id,rows:[{sku:`ROLLBACK-${suffix}`,name:'Valido',price:1,stock:1},{sku:'BAD',name:'Invalido',price:-1,stock:1}]}})).error);
    assert.equal(check(await a.from('products').select('id').eq('tenant_id',ta.id)).length,count);
  });
  await test('imagenes persistentes con aislamiento de escrituras',async()=>{
    const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lS0AAAAASUVORK5CYII=','base64');
    const key=`${ta.id}/smoke-${suffix}.png`;
    check(await a.storage.from('products').upload(key,png,{contentType:'image/png'}));
    assert.ok((await b.storage.from('products').upload(`${ta.id}/foreign-${suffix}.png`,png,{contentType:'image/png'})).error);
    const image=await fetch(a.storage.from('products').getPublicUrl(key).data.publicUrl);assert.equal(image.status,200);
    check(await a.storage.from('products').remove([key]));
  });
  await test('limites de sucursales y suspension aplicados en backend',async()=>{
    check(await platform.rpc('configure_subscription',{p_tenant:ta.id,p_plan:'starter',p_status:'active',p_limits:{max_products:100,max_stores:1,max_orders_per_month:500,max_staff:2},p_features:{delivery:true,loyalty:false,promotions:false,import:false,dispatch:false,analytics:false}}));
    assert.ok((await a.from('store_locations').insert({tenant_id:ta.id,name:'Extra',address:'Test',city:'Test',municipality:'Test'})).error);
    assert.ok((await a.rpc('import_products',{payload:{tenant_id:ta.id,rows:[{sku:'BLOCKED',name:'Sin modulo',price:1,stock:1}]}})).error);
    check(await platform.rpc('set_tenant_subscription',{p_tenant:ta.id,p_plan:'enterprise',p_status:'cancelled'}));
    assert.ok((await customer.rpc('place_order',{payload:payload()})).error);
  });
  check(await platform.rpc('set_tenant_subscription',{p_tenant:ta.id,p_plan:'enterprise',p_status:'active'}));
  await test('compra invitada sin SMTP y sin permisos para crear agencias',async()=>{
    const guest=createClient(base,env.ANON_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
    const signed=check(await guest.auth.signInAnonymously());assert.ok(signed.user.is_anonymous);
    const order=check(await guest.rpc('place_order',{payload:payload(pa,1)}));assert.ok(order.id);
    assert.ok((await guest.rpc('create_new_tenant',{p_name:'No permitido',p_legal_name:'No permitido',p_slug:`guest-${suffix}`,p_plan:'enterprise',p_currency:'CUP'})).error);
    check(await a.from('orders').update({status:'cancelled'}).eq('id',order.id));
  });
  await test('alta de personal y permisos de solo consulta',async()=>{
    if(!accounts.viewer){
      const token=(await a.auth.getSession()).data.session.access_token;
      const response=await fetch(`${base}/functions/v1/manage-staff`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({email:`viewer-${suffix}@stores.local`,fullName:'Solo consulta',role:'viewer'})});
      const data=await response.json();assert.equal(response.status,201,JSON.stringify(data));accounts.viewer={email:data.email,password:data.password};persist();
    }
    const viewer=await login(accounts.viewer);
    assert.equal(check(await viewer.from('orders').select('id').eq('tenant_id',ta.id)).length>0,true);
    const before=check(await a.from('products').select('stock').eq('id',pa.id).single()).stock;
    const result=await viewer.from('products').update({stock:999}).eq('id',pa.id).select();assert.equal(check(result).length,0);
    assert.equal(check(await a.from('products').select('stock').eq('id',pa.id).single()).stock,before);
    const token=(await viewer.auth.getSession()).data.session.access_token;
    const response=await fetch(`${base}/functions/v1/manage-staff`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:'{}'});assert.equal(response.status,403);
  });
  await test('alta multiagencia desde la plataforma con cuenta propietaria real',async()=>{
    const token=(await platform.auth.getSession()).data.session.access_token;
    if(!accounts.provisioned){
      const response=await fetch(`${base}/functions/v1/manage-agency`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({name:'Agencia provisionada de verificacion',legalName:'Pruebas de alta',slug:`provisioned-${suffix}`,email:`provisioned-${suffix}@stores.local`,plan:'growth',currency:'USD'})});
      const data=await response.json();assert.equal(response.status,201,JSON.stringify(data));accounts.provisioned=data;persist();
    }
    const provisioned=await login(accounts.provisioned);
    const profile=check(await provisioned.from('profiles').select('tenant_id,role').single());assert.equal(profile.tenant_id,accounts.provisioned.tenantId);assert.equal(profile.role,'owner');
    check(await platform.rpc('set_tenant_subscription',{p_tenant:accounts.provisioned.tenantId,p_plan:'growth',p_status:'cancelled'}));
  });
  await test('vencimiento del periodo contratado',async()=>{
    check(await platform.rpc('set_tenant_subscription',{p_tenant:ta.id,p_plan:'enterprise',p_status:'active',p_period_end:'2020-01-01T00:00:00Z'}));
    assert.ok((await customer.rpc('place_order',{payload:payload()})).error);
  });
} finally {
  check(await platform.rpc('set_tenant_subscription',{p_tenant:ta.id,p_plan:'enterprise',p_status:'active'}));
  check(await platform.rpc('set_tenant_subscription',{p_tenant:tb.id,p_plan:'enterprise',p_status:'cancelled'}));
  const report={at:new Date().toISOString(),passed:passed.length,checks:passed,tenantIds:[ta.id,tb.id]};
  writeFileSync(new URL('../deploy/verification-report.json',import.meta.url),JSON.stringify(report,null,2),{mode:0o600});
}
console.log(`${passed.length} comprobaciones de integracion aprobadas.`);
