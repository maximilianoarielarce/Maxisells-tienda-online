# MaxiSells

Tienda online en Next.js + PostgreSQL que se mantiene igual al catálogo del mayorista
(productos, categorías, fotos, stock y precios con 10% de recargo).

## Qué incluye

- Portada, catálogo con categorías, buscador (ignora acentos) y orden por precio
- Página de producto con galería, variantes y botón "Mayorista: consultar" por WhatsApp
- Carrito y checkout con Mercado Pago Checkout Pro
- Envío con costo fijo por zona (grupos de provincias)
- Panel `/admin`: historial de sincronizaciones, cotización del dólar (opcional), costos de envío y pedidos
- Sincronización automática con el proveedor (ver abajo)

## Puesta en marcha (en tu compu)

1. **Base de datos**: creá un PostgreSQL (gratis en neon.tech, o desde Vercel → Storage) y copiá la URL de conexión.
2. Copiá `.env.example` como `.env` y completá:
   - `DATABASE_URL`: la URL de la base
   - `SITE_URL`: `http://localhost:3000` en local, o tu dominio cuando la publiques
   - `MP_ACCESS_TOKEN`: Access Token de prueba de Mercado Pago (Tus integraciones → Credenciales de prueba)
   - `ADMIN_PASSWORD` y `ADMIN_SECRET`: clave del panel y un texto largo aleatorio
3. Instalá, cargá el catálogo y levantá la tienda:

   ```bash
   npm install
   npm run db:setup
   npm run sync:rapida
   npm run dev
   ```

   Abrí http://localhost:3000 (el panel está en http://localhost:3000/admin).

`db:setup` crea las tablas y hace la carga inicial desde `data/catalogo.json`.
`sync:rapida` trae lo que haya cambiado en el proveedor desde esa copia.

## Sincronización con el proveedor

| Comando | Qué hace |
|---|---|
| `npm run sync:rapida` | Lee la lista del proveedor y solo relee los productos nuevos o modificados (según la fecha que marca el proveedor). Tarda segundos. |
| `npm run sync:completa` | Relee los casi 3.000 productos. Tarda 2 a 5 minutos. Cubre cambios que no actualizan esa fecha (por ejemplo, stock). |

En los dos casos:
- Los productos nuevos se agregan con su categoría, fotos y precio +10%.
- Los modificados se actualizan (precio, stock, fotos, descripción, categoría).
- Los que el proveedor sacó se **ocultan** (no se borran, para no romper pedidos viejos). Si vuelven, se muestran otra vez.
- Las categorías se arman con las del proveedor; las que quedan vacías no se muestran.
- Se quita la palabra "Scottie" de nombres, direcciones, marcas y descripciones.
- **Frenos de seguridad**: si la lista del proveedor viene vacía o mucho más chica, o fallan muchas páginas
  (por ejemplo, si el proveedor rediseña su web), no se oculta nada y la sincronización queda marcada como error.

El recargo se puede cambiar con la variable `MARKUP_PERCENT` (por defecto 10).

### Automática con GitHub Actions

El archivo `.github/workflows/sync.yml` la programa así (hora de Argentina):
- **Rápida**: cada hora, a los 7 minutos.
- **Completa**: 4:23 h y 14:23 h.

Para activarla:
1. Subí el proyecto a un repositorio **privado** de GitHub.
2. En el repo: Settings → Secrets and variables → Actions → New repository secret,
   nombre `DATABASE_URL`, valor: la URL de tu base de producción.
3. Listo. Para probarla a mano: pestaña Actions → "Sincronizar con el proveedor" → Run workflow.

Si una sincronización falla, GitHub te manda un mail y queda marcada en rojo en el panel `/admin`.
Uso estimado: unos 900 minutos por mes de los 2.000 gratis que da GitHub a los repos privados.

## Fotos

Las fotos se muestran con dirección propia (`/img/<código>.webp`): la tienda las busca en el servidor del
proveedor y Vercel las guarda en caché. En ninguna dirección aparece el proveedor. Si el proveedor cambia
o saca una foto, en tu tienda pasa lo mismo después de la siguiente sincronización.

### Fotos editadas

Algunas fotos del proveedor tienen su nombre o sus precios escritos dentro de la imagen (los combos de
fuegos artificiales). Para esas se usa una versión editada guardada en `public/overrides/`, listada en
`data/fotos-editadas.json`. Si el proveedor cambia esa foto o el precio del producto, la sincronización
lo avisa en el panel `/admin` para volver a editarla.

### Fotos nuevas: edición automática

Cada foto nueva o cambiada del proveedor pasa por `sync/editar_foto.py` antes de mostrarse:
- Si tiene el **nombre del proveedor** escrito, lo borra (lo reconoce por la lectura de texto y por la forma de su placa).
- Si tiene **montos con "$"**, les suma el recargo y los reescribe en el mismo lugar, tamaño y color.
- **Verifica** releyendo la foto editada: el nombre no tiene que aparecer y cada precio nuevo tiene que leerse bien.
  Los montos se confirman leyéndolos varias veces: si las lecturas no coinciden, no se toca nada.
- Si todo salió bien, la foto editada se publica sola. Si algo falla, la foto queda **oculta**.

En el panel `/admin` → "Fotos revisadas automáticamente" podés mirar cada una (original y editada) y elegir
"Está bien", "Mostrar la original" u "Ocultar". No hace falta aprobar nada para que se publiquen las editadas.

Necesita `tesseract` y Python con OpenCV (GitHub Actions los instala solo, ver `sync/requirements.txt`).
Si corrés la sincronización en una compu sin esas herramientas, las fotos nuevas quedan sin mostrarse hasta
la próxima sincronización en GitHub. Montos sin "$" no se tocan (podrían ser litros, watts o códigos).

En los nombres de producto que traen el precio escrito (por ejemplo "Combo Fiesta $200.000"),
la sincronización lo reemplaza por el precio de la tienda.

## Publicar en Vercel

1. Importá el repo de GitHub en Vercel y cargá las mismas variables de entorno (con `SITE_URL` = tu URL).
2. El plan gratuito de Vercel (Hobby) es solo para uso personal no comercial: para una tienda corresponde el plan Pro.

Con `SITE_URL` en https, Mercado Pago avisa los pagos a `/api/mercadopago/webhook` y vuelve
automáticamente a la página del pedido.

## Modo Navidad

Del 16 de diciembre al 10 de enero (hora de Argentina) se activa solo: gorrito sobre el logo, guirnalda de luces
en el header y un regalo animado junto al carrito. El resto del año no se muestra. Las fechas se cambian en
`src/lib/season.ts`.

## Notas

- Los productos sin stock se muestran como "Sin stock" y no se pueden comprar.
- Si una zona no tiene costo cargado, el envío figura "a coordinar" y no se cobra en Mercado Pago.
- El logo (`public/logo.svg`) es provisorio: reemplazalo por el tuyo con el mismo nombre.
