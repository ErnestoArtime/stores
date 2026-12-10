-- An agency is one tenant. All money, stock, entitlements and references are
-- checked in PostgreSQL, including requests made outside the user interface.
create or replace function public.current_profile_has_role(target_tenant_id uuid, allowed_roles public.staff_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.profiles p where p.id = auth.uid()
    and p.tenant_id = target_tenant_id and p.active and p.role = any(allowed_roles));
$$;
revoke all on function public.current_profile_has_role(uuid, public.staff_role[]) from public;
grant execute on function public.current_profile_has_role(uuid, public.staff_role[]) to anon, authenticated;
grant select on public.superadmins to authenticated;
grant select, insert, update on public.tenant_billing to authenticated;

create or replace function app_private.plan_features(p_plan text)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('delivery',true,'promotions',p_plan <> 'starter',
    'loyalty',p_plan <> 'starter','analytics',p_plan <> 'starter',
    'dispatch',p_plan = 'enterprise','import',p_plan = 'enterprise');
$$;
create or replace function app_private.plan_limits(p_plan text)
returns jsonb language sql immutable set search_path = '' as $$
  select case p_plan when 'starter' then '{"max_products":100,"max_stores":1,"max_orders_per_month":500,"max_staff":2}'::jsonb
    when 'growth' then '{"max_products":1000,"max_stores":5,"max_orders_per_month":5000,"max_staff":10}'::jsonb
    else '{"max_products":10000,"max_stores":50,"max_orders_per_month":100000,"max_staff":100}'::jsonb end;
$$;
create or replace function app_private.assert_subscription(p_tenant uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare b public.tenant_billing;
begin
  select * into b from public.tenant_billing where tenant_id = p_tenant;
  if not found or b.status not in ('active','trialing') or
    (b.current_period_end is not null and b.current_period_end < now()) then
    raise exception 'Suscripcion inactiva o periodo vencido. Contacta con la plataforma.' using errcode = 'P0001';
  end if;
end;
$$;

create or replace function app_private.prevent_tenant_protected_changes()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.is_superadmin() and
    (old.plan is distinct from new.plan or old.slug is distinct from new.slug or
     old.features is distinct from new.features or old.limits is distinct from new.limits) then
    raise exception 'Solo la plataforma puede cambiar planes, modulos y limites.';
  end if;
  return new;
end;
$$;

create or replace function public.set_tenant_subscription(p_tenant uuid, p_plan text, p_status text, p_period_end timestamptz default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_superadmin() then raise exception 'Acceso de plataforma requerido.' using errcode = '42501'; end if;
  if p_plan not in ('starter','growth','enterprise') or p_status not in ('active','trialing','past_due','cancelled') then
    raise exception 'Plan o estado invalido.';
  end if;
  update public.tenants set plan=p_plan, features=app_private.plan_features(p_plan), limits=app_private.plan_limits(p_plan) where id=p_tenant;
  if not found then raise exception 'Agencia no encontrada.'; end if;
  insert into public.tenant_billing(tenant_id,plan,status,current_period_end)
    values(p_tenant,p_plan,p_status,p_period_end)
    on conflict(tenant_id) do update set plan=excluded.plan,status=excluded.status,current_period_end=excluded.current_period_end,updated_at=now();
end;
$$;
revoke all on function public.set_tenant_subscription(uuid,text,text,timestamptz) from public;
grant execute on function public.set_tenant_subscription(uuid,text,text,timestamptz) to authenticated;

create or replace function public.create_new_tenant(p_name text,p_legal_name text,p_slug text,p_plan text,p_currency text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare t uuid;
begin
  if auth.uid() is null then raise exception 'Autenticacion requerida.' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
  if exists(select 1 from public.profiles where id=auth.uid()) then raise exception 'Tu cuenta ya pertenece a una agencia.'; end if;
  if length(trim(p_name)) not between 2 and 120 or length(trim(p_legal_name)) not between 2 and 200
     or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(p_slug) not between 3 and 60 then
    raise exception 'Nombre o identificador de agencia invalido.';
  end if;
  if p_plan not in ('starter','growth','enterprise') or p_currency not in ('CUP','USD','MLC') then raise exception 'Plan o moneda invalido.'; end if;
  insert into public.tenants(name,legal_name,slug,plan,currency,features,limits,settings)
    values(trim(p_name),trim(p_legal_name),p_slug,p_plan,p_currency,
      app_private.plan_features(p_plan),app_private.plan_limits(p_plan),
      '{"payment_methods":["cash","transfer"],"notification_channels":[],"delivery_window_options":["Coordinar con la tienda"]}') returning id into t;
  insert into public.tenant_billing(tenant_id,plan,status,current_period_end) values(t,p_plan,'trialing',now()+interval '14 days');
  insert into public.profiles(id,tenant_id,full_name,email,role)
    values(auth.uid(),t,coalesce(nullif(auth.jwt()->'user_metadata'->>'full_name',''),'Propietario'),coalesce(auth.email(),''),'owner');
  insert into public.categories(tenant_id,name,featured) values(t,'General',true);
  return t;
end;
$$;
revoke all on function public.create_new_tenant(text,text,text,text,text) from public;
grant execute on function public.create_new_tenant(text,text,text,text,text) to authenticated;

-- Limits use a tenant row lock, so concurrent requests cannot overshoot a plan.
create or replace function app_private.enforce_resource_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare lim jsonb; n bigint; maximum integer; module text;
begin
  select limits into lim from public.tenants where id=new.tenant_id for update;
  perform app_private.assert_subscription(new.tenant_id);
  if tg_table_name='products' then
    maximum := (lim->>'max_products')::int;
    select count(*) into n from public.products where tenant_id=new.tenant_id;
  elsif tg_table_name='store_locations' then
    maximum := (lim->>'max_stores')::int;
    select count(*) into n from public.store_locations where tenant_id=new.tenant_id;
  elsif tg_table_name='profiles' then
    maximum := (lim->>'max_staff')::int;
    select count(*) into n from public.profiles where tenant_id=new.tenant_id;
  end if;
  if n >= maximum then raise exception 'Limite del plan alcanzado (%). Solicita una ampliacion.', maximum; end if;
  return new;
end;
$$;
drop trigger if exists products_limit_check on public.products;
create trigger products_limit_check before insert on public.products for each row execute function app_private.enforce_resource_limit();
create trigger stores_limit_check before insert on public.store_locations for each row execute function app_private.enforce_resource_limit();
create trigger profiles_limit_check before insert on public.profiles for each row execute function app_private.enforce_resource_limit();

-- Reject references to another agency, even when their UUIDs are known.
create or replace function app_private.validate_tenant_references()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name='products' then
    if not exists(select 1 from public.store_locations where id=new.store_id and tenant_id=new.tenant_id)
      or not exists(select 1 from public.categories where id=new.category_id and tenant_id=new.tenant_id) then
      raise exception 'Sucursal o categoria ajena a la agencia.' using errcode='23514'; end if;
  elsif tg_table_name='orders' then
    if not exists(select 1 from public.store_locations where id=new.store_id and tenant_id=new.tenant_id)
      or (new.assigned_courier_id is not null and not exists(select 1 from public.couriers where id=new.assigned_courier_id and tenant_id=new.tenant_id and active)) then
      raise exception 'Sucursal o mensajero ajeno a la agencia.' using errcode='23514'; end if;
  elsif tg_table_name='order_items' then
    if not exists(select 1 from public.orders where id=new.order_id and tenant_id=new.tenant_id)
      or (new.product_id is not null and not exists(select 1 from public.products where id=new.product_id and tenant_id=new.tenant_id)) then
      raise exception 'Producto o pedido ajeno a la agencia.' using errcode='23514'; end if;
  elsif tg_table_name='delivery_routes' then
    if not exists(select 1 from public.couriers where id=new.courier_id and tenant_id=new.tenant_id and active) then
      raise exception 'Mensajero ajeno a la agencia.' using errcode='23514'; end if;
  elsif tg_table_name='delivery_route_stops' then
    if not exists(select 1 from public.delivery_routes where id=new.route_id and tenant_id=new.tenant_id)
      or not exists(select 1 from public.orders where id=new.order_id and tenant_id=new.tenant_id) then
      raise exception 'Ruta o pedido ajeno a la agencia.' using errcode='23514'; end if;
  end if;
  return new;
end;
$$;
create trigger products_tenant_refs before insert or update on public.products for each row execute function app_private.validate_tenant_references();
create trigger orders_tenant_refs before insert or update on public.orders for each row execute function app_private.validate_tenant_references();
create trigger order_items_tenant_refs before insert or update on public.order_items for each row execute function app_private.validate_tenant_references();
create trigger routes_tenant_refs before insert or update on public.delivery_routes for each row execute function app_private.validate_tenant_references();
create trigger stops_tenant_refs before insert or update on public.delivery_route_stops for each row execute function app_private.validate_tenant_references();

alter table public.orders add column if not exists notes text not null default '';
alter table public.orders add column if not exists idempotency_key text;
create unique index orders_idempotency_idx on public.orders(customer_id,tenant_id,idempotency_key) where idempotency_key is not null;
revoke insert,update on public.orders from authenticated;
revoke insert on public.order_items from authenticated;
grant update(status,assigned_courier_id) on public.orders to authenticated;

create or replace function public.place_order(payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.tenants; s uuid; z public.delivery_zones; p public.products;
  promo public.promotions; item jsonb; result public.orders; items jsonb:='[]';
  sub numeric:=0; shipping numeric:=0; disc numeric:=0; tip numeric:=0;
  q int; monthly bigint; k text; zone_id uuid;
begin
  if auth.uid() is null then raise exception 'Sesion requerida.' using errcode='42501'; end if;
  select * into t from public.tenants where id=(payload->>'tenant_id')::uuid for update;
  if not found then raise exception 'Agencia no encontrada.'; end if;
  perform app_private.assert_subscription(t.id);
  k:=nullif(payload->>'idempotency_key','');
  if k is not null then
    if length(k)>100 then raise exception 'Clave de pedido invalida.'; end if;
    select * into result from public.orders where customer_id=auth.uid() and tenant_id=t.id and idempotency_key=k;
    if found then return jsonb_build_object('id',result.id,'code',result.code,'total',result.total); end if;
  end if;
  select count(*) into monthly from public.orders where tenant_id=t.id and placed_at>=date_trunc('month',now());
  if monthly>=coalesce((t.limits->>'max_orders_per_month')::int,500) then raise exception 'Limite mensual de pedidos alcanzado.'; end if;
  s:=(payload->>'store_id')::uuid;
  if not exists(select 1 from public.store_locations where id=s and tenant_id=t.id) then raise exception 'Sucursal invalida.'; end if;
  if length(trim(coalesce(payload->>'customer_name',''))) not between 2 and 120 or
     coalesce(payload->>'customer_phone','') !~ '^\+[1-9][0-9]{6,14}$' or
     length(trim(coalesce(payload->>'delivery_address',''))) not between 3 and 500 then raise exception 'Datos del cliente invalidos.'; end if;
  if coalesce(payload->>'payment_method','') not in ('cash','transfer','pos') or
    not coalesce(t.settings->'payment_methods','["cash","transfer"]'::jsonb) ? (payload->>'payment_method') then
    raise exception 'Metodo de pago no disponible.'; end if;
  if jsonb_typeof(payload->'lines') <> 'array' or jsonb_array_length(payload->'lines') not between 1 and 50 then raise exception 'Carrito invalido.'; end if;
  if (select count(distinct x->>'productId') from jsonb_array_elements(payload->'lines') x) <> jsonb_array_length(payload->'lines') then
    raise exception 'Productos duplicados en el carrito.'; end if;
  for item in select value from jsonb_array_elements(payload->'lines') order by value->>'productId' loop
    if (item->>'quantity')::numeric <> trunc((item->>'quantity')::numeric) then raise exception 'Cantidad invalida.'; end if;
    q:=(item->>'quantity')::int;
    if q is null or q not between 1 and 10000 then raise exception 'Cantidad invalida.'; end if;
    select * into p from public.products where id=(item->>'productId')::uuid and tenant_id=t.id and store_id=s and status='active' for update;
    if not found then raise exception 'Producto no disponible en esta sucursal.'; end if;
    if p.stock<q then raise exception 'Stock insuficiente: % (% disponibles).',p.name,p.stock; end if;
    sub:=sub+p.price*q;
    items:=items||jsonb_build_array(jsonb_build_object('id',p.id,'name',p.name,'price',p.price,'quantity',q));
  end loop;
  if coalesce((t.features->>'delivery')::boolean,false) then
    zone_id:=nullif(payload->>'delivery_zone','')::uuid;
    select * into z from public.delivery_zones where id=zone_id and tenant_id=t.id and active;
    if not found then raise exception 'Selecciona una zona de entrega valida.'; end if;
    shipping:=z.fee;
    if length(coalesce(payload->>'delivery_window','')) not between 1 and 120 then raise exception 'Selecciona un horario de entrega.'; end if;
  end if;
  if nullif(trim(payload->>'coupon_code'),'') is not null then
    if not coalesce((t.features->>'promotions')::boolean,false) then raise exception 'Cupones no incluidos en el plan.'; end if;
    select * into promo from public.promotions where tenant_id=t.id and upper(code)=upper(trim(payload->>'coupon_code')) and active and starts_at<=now() and ends_at>=now();
    if not found or sub<coalesce(promo.minimum_order_total,0) then raise exception 'Cupon invalido, vencido o minimo de compra no alcanzado.'; end if;
    if coalesce(cardinality(promo.target_category_ids),0)>0 then raise exception 'Este cupon requiere una promocion aplicada por la tienda.'; end if;
    disc:=case promo.type when 'percent' then round(sub*least(promo.value,100)/100,2) when 'fixed' then least(sub,promo.value) when 'free_delivery' then shipping else 0 end;
  end if;
  tip:=round(coalesce((payload->>'tip_amount')::numeric,0),2);
  if tip<0 or tip>1000000 then raise exception 'Propina invalida.'; end if;
  insert into public.orders(tenant_id,store_id,customer_id,code,customer_name,customer_phone,delivery_address,delivery_zone,delivery_window,payment_method,subtotal,delivery_fee,discount,tip_amount,notes,idempotency_key)
    values(t.id,s,auth.uid(),'ORD-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)),trim(payload->>'customer_name'),payload->>'customer_phone',trim(payload->>'delivery_address'),z.name,payload->>'delivery_window',(payload->>'payment_method')::public.payment_method,sub,shipping,disc,tip,left(coalesce(payload->>'notes',''),1000),k) returning * into result;
  for item in select value from jsonb_array_elements(items) loop
    insert into public.order_items(tenant_id,order_id,product_id,name,quantity,unit_price)
      values(t.id,result.id,(item->>'id')::uuid,item->>'name',(item->>'quantity')::int,(item->>'price')::numeric);
    update public.products set stock=stock-(item->>'quantity')::int where id=(item->>'id')::uuid;
  end loop;
  return jsonb_build_object('id',result.id,'code',result.code,'total',result.total);
end;
$$;
revoke all on function public.place_order(jsonb) from public;
grant execute on function public.place_order(jsonb) to authenticated;

create or replace function app_private.enforce_order_transition()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.status is distinct from new.status then
    perform app_private.assert_subscription(new.tenant_id);
    if not ((old.status='placed' and new.status in ('confirmed','cancelled')) or
      (old.status='confirmed' and new.status in ('picking','cancelled')) or
      (old.status='picking' and new.status in ('on_route','cancelled')) or
      (old.status='on_route' and new.status in ('delivered','cancelled'))) then
      raise exception 'Cambio de estado no permitido: % a %.',old.status,new.status;
    end if;
    if new.status='cancelled' then
      update public.products p set stock=p.stock+i.quantity from public.order_items i where i.order_id=new.id and i.product_id=p.id;
    end if;
  end if;
  if new.assigned_courier_id is distinct from old.assigned_courier_id then
    if not exists(select 1 from public.tenants where id=new.tenant_id and (features->>'dispatch')::boolean) then
      raise exception 'Despacho no incluido en el plan.'; end if;
  end if;
  return new;
end;
$$;
create trigger orders_transition before update on public.orders for each row execute function app_private.enforce_order_transition();

-- Keep notification intent locally. Delivery adapters can retry without making
-- checkout/status updates depend on third-party availability or credentials.
create table public.notification_outbox(
  id uuid primary key default gen_random_uuid(),tenant_id uuid not null references public.tenants(id),
  order_id uuid not null references public.orders(id),event_key text not null,
  status text not null default 'pending' check(status in ('pending','sent','failed')),
  attempts int not null default 0,last_error text,created_at timestamptz not null default now());
alter table public.notification_outbox enable row level security;
create policy "Agency staff read notification delivery" on public.notification_outbox for select to authenticated
  using(public.current_profile_has_role(tenant_id,array['owner','manager']::public.staff_role[]));
grant select on public.notification_outbox to authenticated;
create or replace function public.orders_status_notification_trigger()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op='INSERT' or old.status is distinct from new.status then
    insert into public.notification_outbox(tenant_id,order_id,event_key) values(new.tenant_id,new.id,'order_'||new.status);
  end if;
  return new;
end;
$$;
drop trigger if exists orders_status_notification on public.orders;
create trigger orders_status_notification after insert or update of status on public.orders for each row execute function public.orders_status_notification_trigger();
revoke all on function public.notify_order_status_change(uuid,text,text) from public,anon,authenticated;

-- Module checks complement the UI feature guards.
create or replace function app_private.enforce_module_write()
returns trigger language plpgsql security definer set search_path = '' as $$
declare tid uuid; required_module text;
begin
  tid:=case when tg_op='DELETE' then old.tenant_id else new.tenant_id end;
  if auth.uid() is not null and not public.is_superadmin() then
    perform app_private.assert_subscription(tid);
    required_module:=tg_argv[0];
    if not exists(select 1 from public.tenants where id=tid and coalesce((features->>required_module)::boolean,false)) then
      raise exception 'Modulo % no incluido en el plan.',required_module;
    end if;
  end if;
  if tg_op='DELETE' then return old; else return new; end if;
end;
$$;
create trigger promotions_entitlement before insert or update or delete on public.promotions for each row execute function app_private.enforce_module_write('promotions');
create trigger couriers_entitlement before insert or update or delete on public.couriers for each row execute function app_private.enforce_module_write('dispatch');
create trigger routes_entitlement before insert or update or delete on public.delivery_routes for each row execute function app_private.enforce_module_write('dispatch');
create trigger loyalty_entitlement before insert or update or delete on public.loyalty_tiers for each row execute function app_private.enforce_module_write('loyalty');

-- Anonymous storefront reads must not expose billing or customer operations.
revoke all on schema app_private from public,anon,authenticated;
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
create or replace function public.import_products(payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.tenants; s uuid; row jsonb; cat uuid; product uuid; imported int:=0; updated int:=0;
begin
  if auth.uid() is null then raise exception 'Sesion requerida.' using errcode='42501'; end if;
  select * into t from public.tenants where id=(payload->>'tenant_id')::uuid for update;
  if not public.current_profile_has_role(t.id,array['owner','manager','catalog']::public.staff_role[]) then
    raise exception 'No tienes permisos para importar en esta agencia.' using errcode='42501'; end if;
  perform app_private.assert_subscription(t.id);
  if not coalesce((t.features->>'import')::boolean,false) then raise exception 'Importacion no incluida en el plan.'; end if;
  s:=nullif(payload->>'store_id','')::uuid;
  if s is null then select id into s from public.store_locations where tenant_id=t.id order by created_at limit 1; end if;
  if not exists(select 1 from public.store_locations where id=s and tenant_id=t.id) then raise exception 'Sucursal invalida.'; end if;
  if jsonb_typeof(payload->'rows')<>'array' or jsonb_array_length(payload->'rows') not between 1 and 500 then raise exception 'Importa entre 1 y 500 productos.'; end if;
  for row in select value from jsonb_array_elements(payload->'rows') loop
    if length(trim(coalesce(row->>'sku',''))) not between 1 and 80 or
      length(trim(coalesce(row->>'name',''))) not between 1 and 200 or
      (row->>'price')::numeric is null or (row->>'price')::numeric<0 or
      (row->>'stock')::numeric is null or (row->>'stock')::numeric<0 or
      (row->>'stock')::numeric<>trunc((row->>'stock')::numeric) then raise exception 'Fila invalida: %',row->>'sku'; end if;
    insert into public.categories(tenant_id,name) values(t.id,coalesce(nullif(trim(row->>'category'),''),'General'))
      on conflict(tenant_id,name) do update set name=excluded.name returning id into cat;
    select id into product from public.products where tenant_id=t.id and sku=trim(row->>'sku');
    if product is null then
      insert into public.products(tenant_id,store_id,category_id,sku,name,price,stock,unit,description,status)
        values(t.id,s,cat,trim(row->>'sku'),trim(row->>'name'),(row->>'price')::numeric,(row->>'stock')::int,coalesce(row->>'unit','unidad'),coalesce(row->>'description',''),'active');
      imported:=imported+1;
    else
      update public.products set name=trim(row->>'name'),price=(row->>'price')::numeric,stock=(row->>'stock')::int,
        unit=coalesce(row->>'unit','unidad'),description=coalesce(row->>'description',''),category_id=cat where id=product;
      updated:=updated+1;
    end if;
  end loop;
  if nullif(payload->>'import_job_id','') is not null then
    update public.import_jobs set status='completed',valid_rows=imported+updated,issue_count=0,rows_imported=imported,rows_updated=updated
      where id=(payload->>'import_job_id')::uuid and tenant_id=t.id;
  end if;
  return jsonb_build_object('imported',imported,'updated',updated,'issues','[]'::jsonb,'totalValid',imported+updated,'totalInvalid',0);
end;
$$;
revoke all on function public.import_products(jsonb) from public;
grant execute on function public.import_products(jsonb) to authenticated;
notify pgrst, 'reload schema';
