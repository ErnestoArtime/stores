-- Before the migration, write this query's psql -XAt output to a private file
-- and verify the captured grants. It contains only SQL ACL statements.
-- Run as postgres after verifying affected grants are owned by their relation
-- owners and the scope is the same target database. Never commit its output.
select 'BEGIN;';
select format('GRANT %s ON TABLE %I.%I TO %I%s;',
  acl.privilege_type,n.nspname,c.relname,r.rolname,
  case when acl.is_grantable then ' WITH GRANT OPTION' else '' end)
from pg_class c
join pg_namespace n on n.oid=c.relnamespace
cross join lateral aclexplode(c.relacl) acl
join pg_roles r on r.oid=acl.grantee
where n.nspname='public' and c.relkind in ('r','p','v','m','f')
  and r.rolname in ('anon','authenticated')
  and acl.privilege_type in ('TRUNCATE','REFERENCES','TRIGGER','MAINTAIN')
order by c.relname,r.rolname,acl.privilege_type;
select format('ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT %s ON TABLES TO %I%s;',
  acl.privilege_type,r.rolname,
  case when acl.is_grantable then ' WITH GRANT OPTION' else '' end)
from pg_default_acl d
join pg_namespace n on n.oid=d.defaclnamespace
cross join lateral aclexplode(d.defaclacl) acl
join pg_roles r on r.oid=acl.grantee
where d.defaclrole='postgres'::regrole and d.defaclobjtype='r' and n.nspname='public'
  and r.rolname in ('anon','authenticated')
  and acl.privilege_type in ('TRUNCATE','REFERENCES','TRIGGER','MAINTAIN')
order by r.rolname,acl.privilege_type;
select 'COMMIT;';
