-- Deliberately use only a disposable PostgreSQL 17 cluster and fake data.
create role anon;
create role authenticated;
create role service_role;
create schema storage;

create table public.fixture_orders (id int primary key, qty int not null);
alter table public.fixture_orders enable row level security;
create policy order_read on public.fixture_orders for select to authenticated using (true);
create policy order_update on public.fixture_orders for update to authenticated using (true);
insert into public.fixture_orders values (1,2);
grant select on public.fixture_orders to anon;
grant select,insert,update,delete on public.fixture_orders to authenticated;
grant truncate, references, trigger, maintain on public.fixture_orders to anon, authenticated;
grant all on public.fixture_orders to service_role;

create table storage.fixture_other (id int);
grant usage on schema storage to anon;
grant truncate on storage.fixture_other to anon;
alter default privileges for role postgres in schema public grant all on tables to anon, authenticated;

\ir ../migrations/20261210080000_scope_api_table_privileges.sql

create table public.fixture_future (id int);
do $$
declare rel regclass; r text; p text;
begin
  foreach rel in array array['public.fixture_orders'::regclass,'public.fixture_future'::regclass] loop
    foreach r in array array['anon','authenticated'] loop
      foreach p in array array['TRUNCATE','REFERENCES','TRIGGER','MAINTAIN'] loop
        if has_table_privilege(r,rel,p) then
          raise exception 'Table administration privilege remained: % % %',r,rel,p;
        end if;
      end loop;
    end loop;
  end loop;
  if has_table_privilege('anon','public.fixture_orders','INSERT')
     or not has_table_privilege('anon','public.fixture_orders','SELECT')
     or not has_table_privilege('authenticated','public.fixture_orders','INSERT')
     or not has_table_privilege('authenticated','public.fixture_orders','DELETE')
     or not has_table_privilege('service_role','public.fixture_orders','TRUNCATE')
     or not has_table_privilege('anon','storage.fixture_other','TRUNCATE') then
    raise exception 'A permission outside the intended scope changed';
  end if;
end;
$$;
set role anon;
-- The catalog grant works; RLS filters this fake order from anonymous users.
do $$ begin
  if exists(select 1 from public.fixture_orders) then raise exception 'RLS visibility changed'; end if;
end $$;
reset role;
set role authenticated;
update public.fixture_orders set qty=3 where id=1;
do $$ begin
  if (select qty from public.fixture_orders where id=1) is distinct from 3 then
    raise exception 'Normal order workflow regressed';
  end if;
end $$;
reset role;
