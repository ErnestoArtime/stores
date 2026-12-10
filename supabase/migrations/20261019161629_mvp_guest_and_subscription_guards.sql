create function app_private.reject_guest_agency_creation()
returns trigger language plpgsql set search_path='' as $$
begin
  if coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then
    raise exception 'Necesitas una cuenta verificada para crear una agencia.' using errcode='42501';
  end if;
  return new;
end;
$$;
create trigger tenants_verified_owner before insert on public.tenants for each row execute function app_private.reject_guest_agency_creation();

-- Owner accounts cannot reactivate their own suspended plan by changing
-- operational rows or settings. Platform actions remain explicitly authorized.
create function app_private.tenant_settings_subscription()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is not null and not public.is_superadmin() then perform app_private.assert_subscription(new.id); end if;
  return new;
end;
$$;
create trigger tenants_active_settings before update on public.tenants for each row execute function app_private.tenant_settings_subscription();

create function app_private.enforce_period_for_trial()
returns trigger language plpgsql set search_path='' as $$
begin
  if new.status='trialing' and new.current_period_end is null then new.current_period_end:=now()+interval '14 days'; end if;
  return new;
end;
$$;
create trigger billing_trial_period before insert or update on public.tenant_billing for each row execute function app_private.enforce_period_for_trial();
notify pgrst,'reload schema';
