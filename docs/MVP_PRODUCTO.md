# Alcance de producto y monetización

Estado: MVP para piloto supervisado, 20 de octubre de 2026. No es una certificación de seguridad ni una promesa de disponibilidad.

## Valor disponible

Una plataforma atiende varias agencias con aislamiento de datos y permisos por rol. Cada agencia tiene catálogo, sucursales, marca y configuración; los clientes pueden comprar y seguir el estado. La operación cubre inventario, confirmación/preparación/reparto, zonas, mensajeros y rutas con varias entregas.

Pedidos transaccionales: precios/cupones calculados en servidor, descuento de stock con bloqueo, protección contra doble envío y reposición al cancelar. Los puntos se acreditan una vez al entregar con el módulo activo. No hay todavía canje de puntos ni campañas automáticas por segmento.

Importación CSV y equipo reducen trabajo manual. Plataforma permite altas, planes, módulos, límites, suspensión y vencimiento.

## Paquetes iniciales implementados

| Límite | Starter | Growth | Enterprise |
|---|---:|---:|---:|
| Productos | 100 | 1.000 | 10.000 |
| Sucursales | 1 | 5 | 50 |
| Pedidos al mes | 500 | 5.000 | 100.000 |
| Personal | 2 | 10 | 100 |

Los módulos y límites efectivos se ven y personalizan desde plataforma. El servidor exige suscripción activa o de prueba dentro de su vigencia para las operaciones protegidas. El piloto tiene Enterprise activo; las nuevas agencias no heredan ese acceso indefinido.

Modelo comercial sugerido: cuota de puesta en marcha/carga de catálogo, mensualidad por agencia y extras por operación avanzada (reparto, promociones, fidelización, importación o equipo). No se han fijado precios ni contratado proveedores: validar con agencias reales y costes de soporte. La activación tras pago es manual; no se procesan cargos ni renovaciones automáticas.

## No ofrecer todavía como terminado

- Pasarela de pago, conciliación y facturación fiscal; el checkout registra el método, no acredita un cobro.
- WhatsApp, correo y push automáticos: hay plantillas/outbox, faltan proveedores y trabajador de envío.
- Recuperación de invitado en otro dispositivo, canje de puntos y segmentación automática.
- Optimización geográfica de rutas, GPS y prueba fotográfica de entrega.
- Históricos ilimitados: las vistas actuales cargan hasta 1.000 registros; hace falta paginación e informes de servidor para más volumen.
- Aplicación nativa publicada, traducciones completas, soporte offline o PWA verificada.
- Alta disponibilidad, copias externas, avisos operativos y despliegues sin interrupción.

## Salida al mercado

Antes de cobrar: sustituir datos piloto, cambiar credenciales iniciales, confirmar dominio de administración y soporte, configurar copias externas, acordar tratamiento/retención de datos y probar un pedido con la operación real de la agencia. Resolver vulnerabilidades de herramientas de desarrollo antes de ampliar acceso al pipeline. Estas comprobaciones no sustituyen pruebas de carga ni revisión independiente de seguridad.

Siguiente prioridad: primer piloto con pago manual y soporte cercano; después cobros de suscripción, mensajería verificable, recuperación de cuenta, paginación e informes. Agregar módulos si reducen un coste medible o aumentan ventas.
