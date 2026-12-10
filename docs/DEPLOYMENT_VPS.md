# Operación del MVP en el VPS

Actualizado: 20 de octubre de 2026.

## Servicios y accesos

| Componente | Origen en el VPS | Exposición |
|---|---|---|
| Tienda | 127.0.0.1:8102 | https://store.eav-labs.com mediante el túnel existente |
| Panel de agencia | 127.0.0.1:8103 | https://store-admin.eav-labs.com mediante el túnel existente |
| Panel de plataforma | 127.0.0.1:8142 | Privado |
| API integrada | 127.0.0.1:8140 | Las aplicaciones la publican bajo su propio origen |
| Buzón de pruebas | 127.0.0.1:8144 | Privado, no entrega correo a Internet |
| PostgreSQL y archivos | Red Docker stores_backend y volúmenes stores_* | Sin puerto público de base de datos |

Desde otro equipo, crear un túnel SSH con el usuario y host reales del VPS:

```sh
ssh -L 8103:127.0.0.1:8103 -L 8142:127.0.0.1:8142 usuario@host-del-vps
```

Abrir https://store-admin.eav-labs.com para la agencia y http://localhost:8142 mediante SSH para plataforma. No publicar PostgreSQL ni el buzón de pruebas. La publicación del panel conserva todas las demás rutas del túnel y el cierre 404; se guardó una copia privada de configuración y DNS antes del cambio.

## Datos y secretos

`deploy/.env` contiene claves generadas localmente. `deploy/operator-credentials.json` contiene accesos iniciales de propietario y plataforma. Ambos son privados (0600) y excluidos de Git. El archivo de credenciales iniciales no se actualiza al cambiar una contraseña.

El archivo local `deploy/roles.sql` no se publica. Para una instalación nueva, el administrador de la base debe preparar y revisar ese archivo privado antes de iniciar Compose. No copiarlo ni regenerarlo encima de la instalación existente.

La configuración pública llega desde `/runtime-config.js`, sin `service_role` ni contraseña de base de datos. Los recursos estáticos se compilan en `dist/`. La agencia de tienda se selecciona con `?tenant=slug-de-agencia` y se conserva en esa pestaña; el panel obtiene la agencia del perfil del usuario identificado.

`PUBLIC_URL` apunta a https://store.eav-labs.com. Si se añade un dominio, ajustar `AUTH_REDIRECT_URLS` con el origen HTTPS y recrear Auth. La autenticación actual conserva sesión en almacenamiento del navegador mediante el cliente Supabase; no emplea cookies de sesión de servidor. Mantener HTTPS en cualquier origen publicado.

El origen https://store-admin.eav-labs.com ya está permitido. Ambos dominios redirigen HTTP a HTTPS. La tienda y el panel muestran un mensaje inicial incluso antes de cargar el código y permiten reintentar si falla la inicialización. Prueba reproducible: `npm run test:startup` con `ADMIN_URL`, `STOREFRONT_URL` y `CHROMIUM_PATH`.

## Operación y copias

```sh
npm run vps:status
node tools/vps.mjs logs
npm run vps:backup
npm run vps:verify-backup
```

Hay reinicio automático y límites de memoria/logs. El backup diario guarda PostgreSQL e imágenes en `deploy/backups`, privados. La salud del servicio exige una copia reciente. No hay retención automática ni copia fuera del VPS: vigilar espacio y enviar copias cifradas a otra máquina antes de un lanzamiento comercial. Una copia en el mismo disco no protege frente a pérdida del VPS.

La verificación crea una base temporal, restaura el dump, comprueba registros y valida el archivo de imágenes; elimina únicamente esa copia temporal. No sustituye los datos activos. Las utilidades actuales de backup/verificación son para el tamaño del piloto y usan un límite de memoria de 100 MB por archivo.

Para recuperación real: conservar `.env` en un gestor seguro, detener escrituras, copiar el estado actual y restaurar PostgreSQL con `pg_restore` en un entorno aislado compatible; restaurar también las imágenes en el volumen de Storage. Verificar login, catálogo y pedidos antes de cambiar tráfico. No recuperar destructivamente sobre la base activa sin una ventana y copia verificadas.

## Actualizaciones

1. Hacer backup y revisar cambios pendientes.
2. Ejecutar pruebas y compilación en otra copia o durante una ventana de mantenimiento. Este VPS monta `dist/` directamente: compilar en vivo puede interrumpir momentáneamente la aplicación.
3. Ejecutar `npm run vps:migrate` (migraciones transaccionales registradas).
4. Recrear solo los servicios modificados; la API necesita reinicio si cambia su archivo.
5. Probar login, producto, compra y seguimiento desde el dominio público.

No ejecutar `docker compose down -v`: eliminaría datos. No modificar servicios de otros proyectos ni rutas ajenas del túnel.

## Agencias

La agencia piloto se aprovisiona con `npm run vps:provision`. No ejecutar `supabase/seed.sql` sobre datos reales.

Desde plataforma, crear una agencia con nombre, slug, moneda, plan y correo del propietario. Se entrega una contraseña inicial una sola vez; compartirla por canal seguro y cambiarla. Las nuevas agencias comienzan con 14 días de prueba. Activar/suspender plan y vigencia desde plataforma; un propietario no puede autoampliar su plan.

El propietario configura sucursales, categorías, catálogo, zonas, pagos manuales, equipo y marca. Compartir `https://store.eav-labs.com/?tenant=su-slug`.

## Correo y comunicaciones

Sin SMTP externo hay compra como invitado y usuarios provisionados con contraseña. Registro verificado y OTP se ocultan en la tienda mientras `SMTP_CONFIGURED=false`. El invitado debe conservar su navegador para seguir su pedido: el enlace no revela datos personales a usuarios ajenos.

Para correo real se requieren proveedor/credenciales, remitente y DNS verificados. Configurar SMTP y después `SMTP_CONFIGURED=true`. El outbox registra intenciones de notificación, pero este despliegue no tiene trabajador que envíe WhatsApp/email/push. No prometer esas entregas.
