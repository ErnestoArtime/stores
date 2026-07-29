# Auditoria de Row Level Security (RLS)

## Estado actual

Todas las tablas de negocio tienen RLS habilitado. Las politicas se definen en las migraciones y siguen el principio de menor privilegio.

## Matriz de acceso resumen

| Tabla | Anon | Cliente | Staff | Owner/Superadmin |
|-------|------|---------|-------|------------------|
| tenants | lectura | lectura | lectura | superadmin |
| profiles | - | propio | owner | si |
| store_locations | lectura | lectura | manager | si |
| categories | lectura | lectura | catalog | si |
| products | activos | activos | catalog | si |
| delivery_zones | activas | activas | dispatch | si |
| orders | - | propias | staff | si |
| order_items | - | propios | staff | si |
| promotions | activas | activas | manager | si |
| couriers | - | - | dispatch | si |
| import_jobs | - | - | catalog | si |
| notification_templates | - | - | owner | si |
| superadmins | - | - | - | superadmin |
| tenant_billing | - | owner propio | owner propio | superadmin |

## Hallazgos

1. No hay claves `service_role` en el frontend. Las Edge Functions usan `SUPABASE_SERVICE_ROLE_KEY` del entorno.
2. Las politicas `current_profile_has_role` son invoker security; correcto.
3. `superadmins` solo permite lectura a superadmins.
4. `tenants` es publicamente legible para resolver el tenant por slug.

## Recomendaciones

1. Revisar periodicamente que nuevas tablas agreguen `enable row level security`.
2. Auditar que las Edge Functions que usan service_role no expongan datos a traves de parametros no validados.
3. Considerar politicas de acceso a `audit_events` solo para superadmins.
4. Documentar cada politica nueva en este archivo.
