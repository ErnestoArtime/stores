-- Stores needs row-level API access, not table administration.
-- PostgreSQL 17+, applies to public relations only. No row, function, column,
-- sequence, or storage/auth permission is modified. Apply as postgres.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '30s';

revoke truncate, references, trigger, maintain
  on all tables in schema public from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke truncate, references, trigger, maintain on tables from anon, authenticated;

do $$
begin
  if exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    cross join (values ('anon'), ('authenticated')) as r(api_role)
    cross join (values ('TRUNCATE'), ('REFERENCES'), ('TRIGGER'), ('MAINTAIN')) as p(priv)
    where n.nspname = 'public'
      and c.relkind in ('r','p','v','m','f')
      and has_table_privilege(r.api_role, c.oid, p.priv)
  ) then
    raise exception 'Stores API still inherits table administration; review role grants';
  end if;
end;
$$;
commit;
