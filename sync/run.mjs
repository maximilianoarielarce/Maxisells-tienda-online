// Sincroniza la tienda con la web del proveedor.
//   node sync/run.mjs rapida    -> solo productos nuevos o modificados (según la fecha que marca el proveedor)
//   node sync/run.mjs completa  -> relee todos los productos
// Los productos que el proveedor saca se ocultan (no se borran, para no romper pedidos viejos).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPool, fetchText, hasPhotoEditor, parseProduct, processNewImages, productHash, readSitemap, runPool, upsertProduct, SUPPLIER } from './lib.mjs';

const mode = process.argv[2] === 'completa' ? 'completa' : 'rapida';
const pool = createPool();
// Mantiene las tablas al día (agrega columnas nuevas si el proyecto se actualizó); no borra nada.
await pool.query(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../db/schema.sql'), 'utf8'));
const { rows: logRows } = await pool.query('INSERT INTO sync_log (mode) VALUES ($1) RETURNING id', [mode]);
const logId = logRows[0].id;
const stats = { nuevos: 0, actualizados: 0, ocultados: 0, sin_cambios: 0, errores: 0 };
const errors = [];
const warnings = [];

async function finish(ok, extra = '') {
  const notes = [extra, ...new Set(warnings)].filter(Boolean).map((t) => ` — ${t}`).join('');
  const summary = `${Object.entries(stats).map(([k, v]) => `${k.replace('_', ' ')}: ${v}`).join(', ')}${notes}`;
  await pool.query('UPDATE sync_log SET finished_at = NOW(), ok = $1, summary = $2 WHERE id = $3', [ok, summary, logId]);
  await pool.query("DELETE FROM sync_log WHERE id NOT IN (SELECT id FROM sync_log ORDER BY id DESC LIMIT 200)");
  console.log(`[${mode}] ${ok ? 'OK' : 'ERROR'} ${summary}`);
  if (errors.length) console.log(errors.slice(0, 20).join('\n'));
  await pool.end();
  process.exit(ok ? 0 : 1);
}

try {
  const sitemap = await readSitemap();
  const { rows: current } = await pool.query('SELECT source_handle, source_lastmod, active, source_hash FROM products');
  const activeCount = current.filter((p) => p.active).length;

  // Freno de seguridad: si la lista del proveedor viene vacía o mucho más chica, no se toca nada.
  if (sitemap.size === 0 || (activeCount > 100 && sitemap.size < activeCount * 0.5)) {
    await finish(false, `la lista del proveedor trajo ${sitemap.size} productos (hay ${activeCount} activos); no se aplicó ningún cambio`);
  }

  const known = new Map(current.map((p) => [p.source_handle, p]));
  const todo = [...sitemap.entries()].filter(([handle, lastmod]) => {
    if (mode === 'completa') return true;
    const p = known.get(handle);
    return !p || !p.active || !lastmod || p.source_lastmod !== lastmod;
  });
  stats.sin_cambios = sitemap.size - todo.length;

  const gone = [];
  const unchanged = [];
  await runPool(todo, 10, async ([handle, lastmod]) => {
    try {
      const { status, text } = await fetchText(`${SUPPLIER}/productos/${encodeURIComponent(handle)}/`);
      if (status === 404) return gone.push(handle);
      const product = parseProduct(text, handle);
      if (!product || product.variants.length === 0) throw new Error('no se pudo leer la página');
      const prev = known.get(handle);
      if (prev && prev.active && prev.source_hash === productHash(product)) {
        // igual que la última vez: no hace falta volver a guardarlo
        unchanged.push([handle, lastmod]);
        stats.sin_cambios++;
        return;
      }
      const { result, warnings: w } = await upsertProduct(pool, product, lastmod);
      stats[result === 'nuevo' ? 'nuevos' : 'actualizados']++;
      warnings.push(...w);
    } catch (e) {
      stats.errores++;
      errors.push(`${handle}: ${e.message}`);
    }
  });

  if (unchanged.length) {
    await pool.query(
      `UPDATE products p SET synced_at = NOW(), source_lastmod = u.lastmod
       FROM unnest($1::text[], $2::text[]) AS u(handle, lastmod) WHERE p.source_handle = u.handle`,
      [unchanged.map((u) => u[0]), unchanged.map((u) => u[1])]
    );
  }

  // Si fallaron muchas páginas, puede que el proveedor haya cambiado su web: se avisa y no se oculta nada.
  const tooManyErrors = stats.errores > Math.max(20, todo.length * 0.05);
  if (!tooManyErrors) {
    const removed = current.filter((p) => p.active && !sitemap.has(p.source_handle)).map((p) => p.source_handle).concat(gone);
    if (removed.length) {
      const r = await pool.query('UPDATE products SET active = FALSE WHERE source_handle = ANY($1::text[]) AND active', [removed]);
      stats.ocultados = r.rowCount;
    }
  }
  // Fotos nuevas o cambiadas: se borra el nombre del proveedor y se ajustan los precios escritos.
  if (hasPhotoEditor()) {
    const r = await processNewImages(pool);
    if (r.editadas.length) warnings.push(`${r.editadas.length} foto(s) editada(s) automáticamente (podés mirarlas en /admin): ${[...new Set(r.editadas)].join('; ')}`);
    if (r.fallidas.length) warnings.push(`${r.fallidas.length} foto(s) no se pudieron editar y quedaron ocultas, revisalas en /admin: ${[...new Set(r.fallidas)].join('; ')}`);
  }
  const { rows: pend } = await pool.query(
    "SELECT COUNT(*)::int AS n FROM images i WHERE status = 'pendiente' AND EXISTS (SELECT 1 FROM products p WHERE p.active AND i.path = ANY(p.images))"
  );
  if (pend[0].n > 0) warnings.push(`${pend[0].n} foto(s) nueva(s) todavía sin revisar (no se muestran hasta la próxima sincronización en GitHub)`);

  await finish(!tooManyErrors, tooManyErrors ? 'demasiadas páginas fallaron, revisar si el proveedor cambió su web' : '');
} catch (e) {
  errors.push(e.stack || String(e));
  await finish(false, e.message);
}
