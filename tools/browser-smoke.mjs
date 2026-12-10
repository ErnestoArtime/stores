import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
const credentials=JSON.parse(readFileSync(new URL('../deploy/operator-credentials.json',import.meta.url),'utf8'));
const accounts=JSON.parse(readFileSync(new URL('../deploy/verification-accounts.json',import.meta.url),'utf8'));
const storefront=process.env.STOREFRONT_URL || 'http://127.0.0.1:8102';
const admin=process.env.ADMIN_URL || 'http://127.0.0.1:8103';
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
const context=await browser.newContext({viewport:{width:1440,height:1000}});
const page=await context.newPage();
context.setDefaultTimeout(15000);
context.setDefaultNavigationTimeout(20000);
const failures=[];const checks=[];
context.on('page',p=>p.on('pageerror',e=>failures.push(e.message)));
page.on('pageerror',e=>failures.push(e.message));
const record=name=>{checks.push(name);console.log(`OK ${name}`);};
try{
  await page.goto(`${admin}/login`);
  await page.locator('#email').fill(credentials.owner.email);await page.locator('#password').fill(credentials.owner.password);
  await page.getByRole('button',{name:'Iniciar sesion',exact:true}).click();await page.waitForURL('**/dashboard');
  await page.getByRole('heading',{name:'Control diario de tienda y delivery'}).waitFor();record('login real de propietario y carga de su agencia');
  await page.getByRole('link',{name:'Sucursales',exact:true}).click();
  await page.getByRole('heading',{name:'Sucursales',exact:true}).waitFor();
  if(await page.locator('.store-card').count()===0){
    await page.getByRole('button',{name:'Nueva sucursal'}).click();
    await page.getByLabel('Nombre',{exact:true}).fill('Sucursal piloto');await page.getByLabel('Direccion',{exact:true}).fill('Direccion de demostracion 123');
    await page.getByLabel('Ciudad',{exact:true}).fill('La Habana');await page.getByLabel('Municipio',{exact:true}).fill('Plaza');
    await page.getByRole('button',{name:'Guardar sucursal',exact:true}).click();await page.locator('.store-card').first().waitFor();
  }
  record('creacion persistente de sucursales');
  await page.getByRole('link',{name:'Categorias',exact:true}).click();
  await page.getByRole('heading',{name:'Categorias',exact:true}).waitFor();
  if(!await page.getByText('Catalogo piloto',{exact:true}).count()){
    await page.getByRole('button',{name:'Nueva categoria',exact:true}).click();await page.locator('#cat-name').fill('Catalogo piloto');
    await page.getByRole('button',{name:'Crear',exact:true}).click();await page.getByText('Catalogo piloto',{exact:true}).waitFor();
  }
  record('guardado real de categorias');
  await page.getByRole('link',{name:'Productos',exact:true}).click();
  await page.getByRole('heading',{name:'Productos',exact:true}).waitFor();
  if(!await page.getByText('Producto de demostracion',{exact:true}).count()){
    await page.getByRole('button',{name:'Nuevo producto',exact:true}).click();
    await page.locator('#name').fill('Producto de demostracion');await page.locator('#sku').fill('PILOTO-001');
    await page.locator('#description').fill('Producto de prueba para validar el flujo. Archivar antes de cargar el catalogo real.');
    await page.locator('#category').selectOption({label:'Catalogo piloto'});await page.locator('#store').selectOption({label:'Sucursal piloto'});
    await page.locator('#price').fill('100');await page.locator('#stock').fill('20');
    const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lS0AAAAASUVORK5CYII=','base64');
    await page.locator('#image').setInputFiles({name:'producto.png',mimeType:'image/png',buffer:png});
    await page.locator('.image-preview').waitFor();await page.getByRole('button',{name:'Guardar',exact:true}).click();await page.waitForURL('**/catalog/products');
  }
  await page.getByText('Producto de demostracion',{exact:true}).waitFor();record('alta de producto con imagen en el VPS');
  await page.getByRole('link',{name:'Delivery',exact:true}).click();await page.getByRole('button',{name:'Zonas',exact:true}).click();
  await page.getByRole('heading',{name:'Zonas y tarifas de entrega',exact:true}).waitFor();
  if(!await page.getByText('Zona piloto',{exact:true}).count()){
    await page.getByLabel('Nombre',{exact:true}).fill('Zona piloto');await page.getByLabel('Tarifa',{exact:true}).fill('25');
    await page.getByRole('button',{name:'Guardar zona',exact:true}).click();await page.getByText('Zona piloto',{exact:true}).waitFor();
  }
  record('configuracion real de zona de entrega');
  for(const route of ['/orders','/settings','/inventory','/catalog/products','/stores','/customers','/dispatch']){
    console.log(`Verificando ${route}`);
    await page.goto(`${admin}${route}`);await page.locator('stores-admin-shell h1').waitFor();
    for(const width of [320,375,414,768]){
      await page.setViewportSize({width,height:1000});
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);
      assert.equal(overflow,false,`${route}: overflow a ${width}px`);
    }
  }
  record('rutas administrativas y adaptacion movil');
  const customer=await context.newPage();customer.on('pageerror',e=>failures.push(e.message));
  await customer.goto(`${storefront}/`);
  await customer.getByRole('heading',{name:'Producto de demostracion',exact:true}).waitFor();
  const image=customer.locator('img[alt="Producto de demostracion"]');
  await image.evaluate(img=>img.decode());
  assert.equal(await image.evaluate(img=>img.naturalWidth>0),true,'Imagen accesible desde el origen de la tienda');
  await customer.getByRole('button',{name:'Agregar',exact:true}).first().click();
  await customer.getByRole('button',{name:/Ver pedido/}).click();await customer.waitForURL('**/login?returnUrl=%2Fcheckout');
  await customer.locator('ion-input[name=email] input').fill(accounts.customer.email);
  await customer.locator('ion-input[name=password] input').fill(accounts.customer.password);
  await customer.getByRole('button',{name:'Iniciar sesion',exact:true}).click();await customer.waitForURL('**/checkout');
  await customer.locator('input[name=name]').fill('Cliente navegador');await customer.locator('input[name=phone]').fill('+5355551234');
  await customer.locator('textarea[name=address]').fill('Direccion de prueba navegador 123');
  const zoneSelect=customer.locator('stores-choice[name=zone] .choice-trigger');
  await zoneSelect.click();await customer.getByRole('radio',{name:/Zona piloto/}).click();
  await customer.getByRole('button',{name:'Aplicar',exact:true}).click();
  await customer.getByRole('button',{name:'Confirmar pedido',exact:true}).click();await customer.getByRole('heading',{name:'Pedido creado',exact:true}).waitFor();
  const code=(await customer.locator('.order-code').innerText()).trim();
  await customer.getByRole('link',{name:/Seguir pedido/}).click();await customer.getByRole('heading',{name:`Pedido ${code}`,exact:true}).waitFor();
  record('tienda → login → checkout → pedido persistido → seguimiento');
  await page.goto(`${admin}/orders`);await page.getByText(code,{exact:true}).waitFor();
  await page.getByRole('row').filter({hasText:code}).getByRole('link',{name:'Ver detalle'}).click();
  await page.getByRole('button',{name:'Confirmar',exact:true}).click();await page.getByRole('button',{name:'Preparar',exact:true}).waitFor();
  await customer.reload();await customer.getByText('Confirmado',{exact:true}).first().waitFor();
  record('pedido visible en administracion y estado actualizado para el cliente');
  const platform=await context.newPage();platform.on('pageerror',e=>failures.push(e.message));
  await platform.goto('http://127.0.0.1:8142/login');await platform.locator('input[type=email]').fill(credentials.platform.email);await platform.locator('input[type=password]').fill(credentials.platform.password);
  await platform.getByRole('button',{name:'Entrar',exact:true}).click();await platform.getByRole('link',{name:'Tenants',exact:true}).click();
  await platform.getByText('Agencia piloto',{exact:true}).waitFor();record('acceso de plataforma y listado multiagencia');
  assert.deepEqual(failures,[],'Errores de JavaScript en las aplicaciones');
  writeFileSync(new URL('../deploy/verification-browser.json',import.meta.url),JSON.stringify({at:new Date().toISOString(),checks,errors:failures,orderCode:code},null,2),{mode:0o600});
}catch(error){await page.screenshot({path:'/tmp/stores-browser-failure.png',fullPage:true});console.error(JSON.stringify({url:page.url(),errors:failures}));throw error;}
finally{await browser.close();}
