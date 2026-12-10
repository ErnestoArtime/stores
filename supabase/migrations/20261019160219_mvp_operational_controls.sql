-- Tenant-owned images: knowledge of another agency's object path gives no
-- write access. Public reading is intentional for the storefront catalog.
drop policy if exists "Authenticated can upload products bucket" on storage.objects;
drop policy if exists "Authenticated can update products bucket" on storage.objects;
create policy "Agency catalog staff upload images" on storage.objects for insert to authenticated
  with check(bucket_id='products' and exists(select 1 from public.profiles p where p.id=auth.uid() and p.active and p.role in ('owner','manager','catalog') and p.tenant_id::text=split_part(name,'/',1)));
create policy "Agency catalog staff update images" on storage.objects for update to authenticated
  using(bucket_id='products' and exists(select 1 from public.profiles p where p.id=auth.uid() and p.active and p.role in ('owner','manager','catalog') and p.tenant_id::text=split_part(name,'/',1)))
  with check(bucket_id='products' and exists(select 1 from public.profiles p where p.id=auth.uid() and p.active and p.role in ('owner','manager','catalog') and p.tenant_id::text=split_part(name,'/',1)));
create policy "Agency catalog staff delete images" on storage.objects for delete to authenticated
  using(bucket_id='products' and exists(select 1 from public.profiles p where p.id=auth.uid() and p.active and p.role in ('owner','manager','catalog') and p.tenant_id::text=split_part(name,'/',1)));
update storage.buckets set file_size_limit=10485760,allowed_mime_types=array['image/jpeg','image/png','image/webp','image/gif'] where id='products';

grant insert on public.profiles to authenticated;
grant update(full_name,role,active) on public.profiles to authenticated;

create or replace function app_private.require_active_subscription()
returns trigger language plpgsql security definer set search_path='' as $$
declare tid uuid;
begin
  tid:=case when tg_op='DELETE' then old.tenant_id else new.tenant_id end;
  if auth.uid() is not null then perform app_private.assert_subscription(tid); end if;
  if tg_op='DELETE' then return old; else return new; end if;
end;
$$;
create trigger products_subscription before update or delete on public.products for each row execute function app_private.require_active_subscription();
create trigger stores_subscription before update or delete on public.store_locations for each row execute function app_private.require_active_subscription();
create trigger categories_subscription before insert or update or delete on public.categories for each row execute function app_private.require_active_subscription();
create trigger zones_subscription before insert or update or delete on public.delivery_zones for each row execute function app_private.require_active_subscription();

create or replace function public.configure_subscription(p_tenant uuid,p_plan text,p_status text,p_limits jsonb,p_features jsonb,p_period_end timestamptz default null)
returns void language plpgsql security definer set search_path='' as $$
declare k text;
begin
  if not public.is_superadmin() then raise exception 'Acceso de plataforma requerido.' using errcode='42501'; end if;
  for k in select unnest(array['max_products','max_stores','max_orders_per_month','max_staff']) loop
    if jsonb_typeof(p_limits->k)<>'number' or (p_limits->>k)::numeric < 1 or (p_limits->>k)::numeric>1000000
       or (p_limits->>k)::numeric<>trunc((p_limits->>k)::numeric) then raise exception 'Limites invalidos.'; end if;
  end loop;
  for k in select unnest(array['delivery','loyalty','promotions','import','dispatch','analytics']) loop
    if jsonb_typeof(p_features->k)<>'boolean' then raise exception 'Modulos invalidos.'; end if;
  end loop;
  perform public.set_tenant_subscription(p_tenant,p_plan,p_status,p_period_end);
  update public.tenants set limits=p_limits,features=p_features where id=p_tenant;
end;
$$;
revoke all on function public.configure_subscription(uuid,text,text,jsonb,jsonb,timestamptz) from public;
grant execute on function public.configure_subscription(uuid,text,text,jsonb,jsonb,timestamptz) to authenticated;

create or replace function public.create_delivery_route(p_tenant uuid,p_courier uuid,p_zone text,p_orders uuid[])
returns uuid language plpgsql security definer set search_path='' as $$
declare r uuid; o uuid; i int:=0;
begin
  if not public.current_profile_has_role(p_tenant,array['owner','manager','dispatch']::public.staff_role[]) then raise exception 'Sin permisos de despacho.' using errcode='42501'; end if;
  perform app_private.assert_subscription(p_tenant);
  if cardinality(p_orders) not between 1 and 50 or cardinality(p_orders) is null then raise exception 'Selecciona entre 1 y 50 pedidos.'; end if;
  if cardinality(p_orders)<>(select count(distinct x) from unnest(p_orders) x) then raise exception 'Pedidos duplicados.'; end if;
  insert into public.delivery_routes(tenant_id,courier_id,zone_name,started_at) values(p_tenant,p_courier,left(p_zone,100),now()) returning id into r;
  foreach o in array p_orders loop
    perform 1 from public.orders where id=o and tenant_id=p_tenant and status='picking' for update;
    if not found then raise exception 'Todos los pedidos deben estar en preparacion y pertenecer a la agencia.'; end if;
    if exists(select 1 from public.delivery_route_stops s join public.delivery_routes d on d.id=s.route_id where s.order_id=o and d.completed_at is null) then raise exception 'El pedido ya pertenece a una ruta activa.'; end if;
    update public.orders set status='on_route',assigned_courier_id=p_courier where id=o;
    i:=i+1;
    insert into public.delivery_route_stops(tenant_id,route_id,order_id,stop_order,eta_minutes) values(p_tenant,r,o,i,i*15);
  end loop;
  return r;
end;
$$;
revoke all on function public.create_delivery_route(uuid,uuid,text,uuid[]) from public;
grant execute on function public.create_delivery_route(uuid,uuid,text,uuid[]) to authenticated;

create or replace function app_private.complete_route_stop()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.status='delivered' then update public.delivery_route_stops set delivered_at=now() where order_id=new.id and delivered_at is null; end if;
  update public.delivery_routes d set completed_at=now() where d.completed_at is null and exists(select 1 from public.delivery_route_stops s where s.route_id=d.id and s.order_id=new.id)
    and not exists(select 1 from public.delivery_route_stops s join public.orders o on o.id=s.order_id where s.route_id=d.id and o.status not in ('delivered','cancelled'));
  return new;
end;
$$;
create trigger orders_route_completion after update of status on public.orders for each row execute function app_private.complete_route_stop();
notify pgrst,'reload schema';
