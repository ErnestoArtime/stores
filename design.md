# Stores — diseño urbano de compra

Línea confirmada por el usuario: urbana y contrastada. Alcance inicial: tienda y checkout, sin rediseñar paneles ni cambiar rutas o reglas comerciales.

## Genre y estructura

Editorial funcional, tema Brutal contenido. Catálogo como inventario visual; checkout como formulario de compra. Cabecera N9 de marca y acciones reales. Pie Ft2 operativo, reservado por Ionic fuera del área desplazable, nunca superpuesto. Sin decoración añadida ni nuevas fotografías.

## Sistema compartido

Fuente de verdad: `tokens.css`. Fondo neutro claro, carbón para títulos y botones principales, verde de la agencia para estados y acentos. Space Grotesk 700 para títulos y precios; IBM Plex Sans 400–700 para formularios y lectura, alojadas localmente. Sin cursiva en títulos. Escala de espacio de 4 px y controles de 48 px. Bordes constantes, radios 6–8 px, sin cristal ni sombras decorativas.

Botones: verbos en español, una línea, foco visible, presión discreta; sin animaciones de entrada. Campos con etiquetas visibles. Selectores mediante diálogo HTML con radios nativos, Aplicar/Cancelar, Escape, cierre exterior y restauración del foco. Errores con texto; envío con estado de carga y confirmación persistente. Reducción de movimiento respetada.

Comprobar 320, 375, 414 y 768 px, teclado y carrito vacío/con productos. Conservar los datos, las fotos de demostración y todas las funciones existentes. No introducir métricas ni valoraciones inventadas.

## Exports

CSS completo: `tokens.css`, importado por el estilo de storefront.

### Tailwind v4 (adaptación opcional; no usado en esta aplicación)
```css
@theme { --color-paper: oklch(97% 0.006 175); --color-ink: oklch(21% 0.012 175); --font-display: 'Space Grotesk', sans-serif; --font-body: 'IBM Plex Sans', sans-serif; --spacing-md: 1rem; --radius-card: 8px; }
```

### DTCG
```json
{"color":{"paper":{"$value":"oklch(97% 0.006 175)","$type":"color"},"ink":{"$value":"oklch(21% 0.012 175)","$type":"color"}},"font":{"display":{"$value":"Space Grotesk","$type":"fontFamily"},"body":{"$value":"IBM Plex Sans","$type":"fontFamily"}}}
```

### shadcn/ui (adaptación opcional)
```css
:root { --background: 97% 0.006 175; --foreground: 21% 0.012 175; --primary: 21% 0.012 175; --primary-foreground: 99% 0.003 175; --border: 81% 0.012 175; --ring: 54% 0.16 65; --radius: 6px; }
```
