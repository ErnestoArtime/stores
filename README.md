# Stores — comercio y delivery para agencias

Monorepo Angular/Ionic/Nx con tienda, panel de agencia y panel de plataforma. El MVP usa PostgreSQL, autenticación e imágenes alojados en el propio VPS; no necesita Supabase Cloud.

Catálogo y sucursales, imágenes, stock, carrito, compra como invitado o usuario, cupones, seguimiento, pedidos, mensajeros, rutas, importación CSV, puntos de fidelización, personal por roles y planes por agencia. Precios, descuentos, límites y permisos se validan en el servidor.

La tienda publicada es [store.eav-labs.com](https://store.eav-labs.com) y el panel de agencias es [store-admin.eav-labs.com](https://store-admin.eav-labs.com). Los paneles requieren identificación; plataforma sigue privada. El catálogo inicial es de demostración: sustituirlo antes de vender.

## Arranque en un VPS nuevo

Requisitos: Node.js compatible con Angular 21, npm, Docker y Compose.

```sh
npm ci
npm run build
npm run vps:init
# Revisar deploy/.env: origen HTTPS, redirecciones y SMTP si se utiliza.
npm run vps:up
npm run vps:migrate
npm run vps:provision
docker compose --env-file deploy/.env -f deploy/compose.yaml --profile standalone up -d
```

En este VPS las aplicaciones web existentes se conectan con `npm run vps:web`; no usar standalone simultáneamente porque ocuparía los mismos puertos.

Los accesos iniciales están en `deploy/operator-credentials.json` (privado, no versionado). Cambiar contraseñas antes de entregar accesos. Nunca copiar claves del servidor al frontend.

## Desarrollo y comprobaciones

```sh
npm start
npm run start:admin
npm test
npm run test:integration
CHROMIUM_PATH=/ruta/al/chrome npm run test:browser
npm run vps:verify-backup
```

Las pruebas de integración necesitan el backend aprovisionado y crean agencias de verificación. Las de navegador crean datos piloto y un pedido real de prueba. Revisar sus efectos antes de ejecutarlas sobre una operación comercial.

## Documentación

- [Despliegue, accesos y recuperación](docs/DEPLOYMENT_VPS.md).
- [Alcance comercial y pendientes](docs/MVP_PRODUCTO.md).
- [Evidencia de verificación](docs/VERIFICACION_MVP.md).
- [Plan de mejoras histórico](docs/PLAN_DE_MEJORAS.md).

El MVP permite un piloto con cobro y activación manuales. No incluye todavía cobros de suscripción automáticos, envío real de notificaciones ni respaldo externo al VPS.
