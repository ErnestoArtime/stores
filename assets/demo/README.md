# Imágenes de muestra del MVP

Fotos generadas con la herramienta integrada de generación de imágenes de Codex, sin marcas ni personas reales. Son material de demostración, no fotografías de un inventario o local existente.

Archivos finales:

- `product-essentials-v1.webp`: compra de alimentación sobre fondo neutro.
- `grocery-store-v1.webp`: interior de una tienda de barrio.

Las versiones web usan WebP para reducir la descarga. Los originales generados se conservan fuera del repositorio; la aplicación no depende de ellos ni de servicios de imágenes externos.

Instalación reproducible desde la raíz del proyecto: `node tools/install-demo-images.mjs` muestra los destinos sin modificar nada. Añadir `--apply` publica las imágenes en Storage del VPS y actualiza únicamente el producto «Producto de demostracion» y «Sucursal piloto» de `demo-market`; si falta el banner de esa agencia, reutiliza la portada de la tienda. Se guarda el estado previo en un archivo privado de verificación y se comprueba que las referencias no hayan cambiado durante la operación. No se borran las imágenes previas, no se crean productos y no se cambian precios ni stock.

## Prompts finales (modo integrado, no CLI)

### Producto — product-mockup

Photorealistic square ecommerce still life of a reusable kraft grocery bag with a clear unbranded bag of rice, an unbranded glass bottle of cooking oil, two tomatoes and a green pepper arranged neatly on a light warm stone tabletop. Clean warm off-white background, soft natural daylight, realistic textures, everyday grocery shopping, centered composition with comfortable crop margins. No people, text, labels, logos or watermark. Generic sample for a demo grocery catalog, not a branded product.

### Sucursal — photorealistic-natural

Realistic wide editorial photograph of a clean welcoming small neighborhood grocery store interior, fresh vegetables in wooden crates in foreground, neatly arranged grocery shelves receding into background, modest checkout counter, daylight through entrance, warm natural materials and subtle muted green accents. Eye-level view, everyday retail space, landscape card and banner composition, not a luxury supermarket. No people, readable signs or labels, logos or watermark.
