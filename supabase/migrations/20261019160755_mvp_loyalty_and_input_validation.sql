-- Validate structure before entering the transactional checkout implementation.
alter function public.place_order(jsonb) rename to place_order_transaction;
alter function public.place_order_transaction(jsonb) set schema app_private;
revoke all on function app_private.place_order_transaction(jsonb) from public,anon,authenticated;
create function public.place_order(payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if coalesce(jsonb_typeof(payload),'null')<>'object' or
    coalesce(jsonb_typeof(payload->'lines'),'null')<>'array' or
    coalesce(jsonb_typeof(payload->'tenant_id'),'null')<>'string' or
    coalesce(jsonb_typeof(payload->'store_id'),'null')<>'string' then
    raise exception 'Solicitud de pedido incompleta.';
  end if;
  return app_private.place_order_transaction(payload);
end;
$$;
revoke all on function public.place_order(jsonb) from public;
grant execute on function public.place_order(jsonb) to authenticated;

alter function public.import_products(jsonb) rename to import_products_transaction;
alter function public.import_products_transaction(jsonb) set schema app_private;
revoke all on function app_private.import_products_transaction(jsonb) from public,anon,authenticated;
create function public.import_products(payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if coalesce(jsonb_typeof(payload),'null')<>'object' or
     coalesce(jsonb_typeof(payload->'rows'),'null')<>'array' or
     coalesce(jsonb_typeof(payload->'tenant_id'),'null')<>'string' then
    raise exception 'Solicitud de importacion incompleta.';
  end if;
  return app_private.import_products_transaction(payload);
end;
$$;
revoke all on function public.import_products(jsonb) from public;
grant execute on function public.import_products(jsonb) to authenticated;

create table public.loyalty_balances(
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  customer_id uuid not null references auth.users(id) on delete cascade,
  points bigint not null default 0,total_spent numeric(14,2) not null default 0,
  updated_at timestamptz not null default now(),primary key(tenant_id,customer_id));
create table public.loyalty_ledger(
  id uuid primary key default gen_random_uuid(),tenant_id uuid not null references public.tenants(id) on delete cascade,
  customer_id uuid not null references auth.users(id) on delete cascade,
  order_id uuid not null unique references public.orders(id) on delete cascade,
  points bigint not null,amount numeric(12,2) not null,created_at timestamptz not null default now());
alter table public.loyalty_balances enable row level security;
alter table public.loyalty_ledger enable row level security;
create policy "Customers and agency read loyalty balances" on public.loyalty_balances for select to authenticated
  using(customer_id=auth.uid() or public.current_profile_has_role(tenant_id,array['owner','manager']::public.staff_role[]));
create policy "Customers and agency read loyalty ledger" on public.loyalty_ledger for select to authenticated
  using(customer_id=auth.uid() or public.current_profile_has_role(tenant_id,array['owner','manager']::public.staff_role[]));
grant select on public.loyalty_balances,public.loyalty_ledger to authenticated;
grant all on public.loyalty_balances,public.loyalty_ledger to service_role;
create function app_private.credit_loyalty_on_delivery()
returns trigger language plpgsql security definer set search_path='' as $$
declare amount numeric; multiplier numeric; points_earned bigint;
begin
  if new.status='delivered' and old.status<>'delivered' and new.customer_id is not null
    and exists(select 1 from public.tenants where id=new.tenant_id and (features->>'loyalty')::boolean) then
    amount:=greatest(new.subtotal-new.discount,0);
    select coalesce(max(points_multiplier),1) into multiplier from public.loyalty_tiers where tenant_id=new.tenant_id and active
      and minimum_spend<=amount+coalesce((select total_spent from public.loyalty_balances where tenant_id=new.tenant_id and customer_id=new.customer_id),0);
    points_earned:=floor(amount*multiplier/100);
    insert into public.loyalty_ledger(tenant_id,customer_id,order_id,points,amount)
      values(new.tenant_id,new.customer_id,new.id,points_earned,amount) on conflict(order_id) do nothing;
    if found then
      insert into public.loyalty_balances(tenant_id,customer_id,points,total_spent) values(new.tenant_id,new.customer_id,points_earned,amount)
        on conflict(tenant_id,customer_id) do update set points=public.loyalty_balances.points+excluded.points,total_spent=public.loyalty_balances.total_spent+excluded.total_spent,updated_at=now();
    end if;
  end if;
  return new;
end;
$$;
create trigger orders_loyalty after update of status on public.orders for each row execute function app_private.credit_loyalty_on_delivery();

-- Aggregate only orders visible to the caller under RLS.
create view public.customer_statistics with(security_invoker=true) as
  select tenant_id,customer_id,max(customer_name) as customer_name,max(customer_phone) as customer_phone,
    count(*) as total_orders,count(*) filter(where status='delivered') as delivered_orders,
    coalesce(sum(total) filter(where status='delivered'),0) as delivered_revenue,max(placed_at) as last_order_at
  from public.orders group by tenant_id,customer_id;
grant select on public.customer_statistics to authenticated;
notify pgrst,'reload schema';
