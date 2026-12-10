# Verificar Stores antes de un despliegue

En un entorno de prueba con datos ficticios: instalar con `npm ci`, ejecutar
`npm test` y compilar la tienda, administración y plataforma con `npm run build`.
No apuntar los ejercicios de compra, despacho o restauración al servicio activo.

Criterios del piloto:

- Abrir el catálogo desde móvil, seleccionar sucursal y revisar el total.
- Crear un pedido ficticio, reintentar con la misma clave y comprobar que
  conserva la referencia y descuenta existencias una sola vez.
- Desde el panel, confirmar, preparar, pasar a reparto y entregar ese pedido.
  Desde la tienda, revisar que el código original muestra el estado final.
- Comprobar que los permisos separan clientes y agencias.
- Ensayar la restauración de base e imágenes fuera del entorno activo.

No se incluyen informes históricos, capturas, cuentas de verificación ni
archivos de despliegue con credenciales. Estas pruebas no acreditan cobros
en línea, entrega de mensajes externos ni recuperación de todo el VPS.
