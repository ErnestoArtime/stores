-- The platform can onboard paying agencies without depending on outbound SMTP.
-- The Auth account is provisioned by the private API; all business rows are
-- created in one transaction under the platform administrator's JWT.
create function public.provision_agency(p_owner uuid,p_name text,p_legal_name text,p_slug text,p_plan text,p_currency text)
returns uuid language plpgsql security definer set search_path='' as $$
declare t uuid; owner_email text;
begin
  if not public.is_superadmin() then raise exception 'Acceso de plataforma requerido.' using errcode='42501'; end if;
  select email into owner_email from auth.users where id=p_owner and email_confirmed_at is not null;
  if owner_email is null or exists(select 1 from public.profiles where id=p_owner) then raise exception 'La cuenta propietaria no esta disponible.'; end if;
  if p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(p_slug) not between 3 and 60 or
     length(trim(p_name)) not between 2 and 120 or length(trim(p_legal_name)) not between 2 and 200 then raise exception 'Nombre o identificador invalido.'; end if;
  if p_plan not in ('starter','growth','enterprise') or p_currency not in ('CUP','USD','MLC') then raise exception 'Plan o moneda invalido.'; end if;
  insert into public.tenants(name,legal_name,slug,plan,currency,features,limits,settings)
    values(trim(p_name),trim(p_legal_name),p_slug,p_plan,p_currency,app_private.plan_features(p_plan),app_private.plan_limits(p_plan),
      '{"payment_methods":["cash","transfer"],"notification_channels":[],"delivery_window_options":["Coordinar con la tienda"]}') returning id into t;
  insert into public.tenant_billing(tenant_id,plan,status,current_period_end) values(t,p_plan,'trialing',now()+interval '14 days');
  insert into public.profiles(id,tenant_id,full_name,email,role) values(p_owner,t,trim(p_name),owner_email,'owner');
  insert into public.categories(tenant_id,name,featured) values(t,'General',true);
  return t;
end;
$$;
revoke all on function public.provision_agency(uuid,text,text,text,text,text) from public;
grant execute on function public.provision_agency(uuid,text,text,text,text,text) to authenticated;

create function public.get_my_loyalty(p_tenant uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
  select coalesce((select jsonb_build_object('points',points,'totalSpent',total_spent)
    from public.loyalty_balances where tenant_id=p_tenant and customer_id=auth.uid()),'{"points":0,"totalSpent":0}'::jsonb);
$$;
revoke all on function public.get_my_loyalty(uuid) from public;
grant execute on function public.get_my_loyalty(uuid) to authenticated;

create index orders_customer_time_idx on public.orders(customer_id,placed_at desc);
create function app_private.rate_limit_customer_orders()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.customer_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(new.customer_id::text,11));
    if (select count(*) from public.orders where customer_id=new.customer_id and placed_at>now()-interval '1 minute')>=30 then
      raise exception 'Demasiados pedidos. Intenta de nuevo en un minuto.';
    end if;
  end if;
  return new;
end;
$$;
create trigger orders_customer_rate before insert on public.orders for each row execute function app_private.rate_limit_customer_orders();
notify pgrst,'reload schema';
