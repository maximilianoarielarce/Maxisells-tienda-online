// Lectura de la web del proveedor y carga en la base de MaxiSells.
// Lo usan db/setup.mjs (carga inicial) y sync/run.mjs (sincronización).
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Fotos del proveedor reemplazadas por una versión editada (public/overrides/...).
const OVERRIDES = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/fotos-editadas.json'), 'utf8'));

export const SUPPLIER = (process.env.SUPPLIER_URL || 'https://scottielectronics.com.ar').replace(/\/$/, '');
export const MARKUP = Number(process.env.MARKUP_PERCENT ?? 10);

// ---------- Base de datos ----------

export function createPool() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('Falta DATABASE_URL');
  const local = /localhost|127\.0\.0\.1/.test(url);
  return new pg.Pool({ connectionString: url, ssl: local ? false : { rejectUnauthorized: false }, max: 4 });
}

// ---------- Descarga ----------

export async function fetchText(url, tries = 4) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'MaxiSells-sync/1.0' }, signal: AbortSignal.timeout(60000) });
      if (res.status === 404) return { status: 404, text: '' };
      if (res.ok) return { status: 200, text: await res.text() };
      last = new Error(`HTTP ${res.status} en ${url}`);
    } catch (e) {
      last = e;
    }
    await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
  }
  throw last;
}

/** Lista de productos del proveedor: Map(handle -> lastmod). */
export async function readSitemap() {
  const { text } = await fetchText(`${SUPPLIER}/sitemap.xml`);
  const map = new Map();
  const re = /<url>\s*<loc>([^<]*\/productos\/([^/<]+)\/?)<\/loc>(?:\s*<lastmod>([^<]*)<\/lastmod>)?/g;
  for (const m of text.matchAll(re)) map.set(decodeURIComponent(m[2]), m[3] ?? null);
  return map;
}

// ---------- Lectura de una página de producto ----------

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export function unescapeHtml(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}
const stripTags = (s) => unescapeHtml(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const jsonString = (s) => {
  try { return unescapeHtml(JSON.parse(`"${s}"`)); } catch { return unescapeHtml(s); }
};

export function parseProduct(html, handle) {
  const i = html.indexOf('id="single-product"');
  if (i < 0) return null;
  const vm = html.slice(i).match(/data-variants="([^"]*)"/);
  if (!vm) return null;
  const rawVariants = JSON.parse(unescapeHtml(vm[1]));

  const j = html.indexOf('product-description user-content', i);
  let description = '';
  if (j > 0) {
    const k = html.indexOf('>', j) + 1;
    let d = html.slice(k, html.indexOf('js-nubesdk-slot', k));
    d = d.slice(0, d.lastIndexOf('</div>'));
    const blocks = [...d.matchAll(/<(p|ul|ol|h\d)[^>]*>[\s\S]*?<\/\1>/g)].map((m) => m[0]);
    description = blocks.length ? blocks.join('') : d.trim();
  }

  const seg = html.slice(i, j > 0 ? j : i + 200000);
  const images = [];
  for (const m of seg.matchAll(/\/\/acdn-us\.mitiendanube\.com\/stores\/[\d/]+\/products\/[^"\s,]+?-1024-1024\.\w+/g)) {
    const u = `https:${m[0]}`;
    if (!images.includes(u)) images.push(u);
  }

  const bc = html.match(/"@type": "BreadcrumbList"[\s\S]*?"itemListElement": \[([\s\S]*?)\]\s*\}/);
  const crumbs = bc ? [...bc[1].matchAll(/"name": "((?:[^"\\]|\\.)*)"/g)].map((m) => jsonString(m[1])) : [];
  const brand = html.match(/"brand": \{\s*"@type": "Brand",\s*"name": "((?:[^"\\]|\\.)*)"/);
  const labels = [...seg.matchAll(/<label[^>]*for="variation_\d+"[^>]*>([\s\S]*?)<\/label>/g)].map((m) => stripTags(m[1]).replace(/:$/, ''));
  const h1 = html.slice(Math.max(0, i - 20000)).match(/<h1[^>]*>([\s\S]*?)<\/h1>/);

  return {
    handle,
    name: crumbs.length ? crumbs[crumbs.length - 1] : h1 ? stripTags(h1[1]) : handle,
    brand: brand ? jsonString(brand[1]) : null,
    categories: crumbs.slice(1, -1),
    description_html: description,
    images,
    option_names: labels,
    variants: rawVariants.map((v) => ({
      sku: v.sku ?? null,
      price: v.price_number,
      compare_at: v.compare_at_price_number ?? null,
      available: !!v.available,
      options: [v.option0, v.option1, v.option2].filter(Boolean),
      image_url: v.image_url ? `https:${v.image_url.replace(/^https?:/, '')}` : null,
    })),
  };
}

// ---------- Limpieza: sin rastros del proveedor ----------

const SUPPLIER_WORD = /\bscottie\b/gi;
export const cleanText = (s) => (s ?? '').replace(SUPPLIER_WORD, ' ').replace(/\s{2,}/g, ' ').replace(/\s+([,.;:)])/g, '$1').trim();

export function cleanDescription(html) {
  const blocks = [...html.matchAll(/<(p|ul|ol|h\d)[^>]*>[\s\S]*?<\/\1>/g)].map((m) => m[0]);
  const kept = (blocks.length ? blocks : [html]).filter((b) => !/scottie|bel[aá]ustegui/i.test(b));
  return kept
    .join('')
    .replace(SUPPLIER_WORD, '')
    .replace(/<(script|style|iframe|object|embed|form)[\s\S]*?<\/\1>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '');
}

export const slugify = (s) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/scottie/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const thousands = (n) => Math.round(n).toLocaleString('de-DE');

/** Si el nombre (o la dirección) trae escrito el precio del proveedor, lo cambia por el precio de la tienda. */
function replaceSupplierPrice(text, supplierPrice, sep = '.') {
  if (!supplierPrice || !Number.isInteger(supplierPrice)) return text;
  const from = thousands(supplierPrice).replace(/\./g, sep);
  const to = thousands(withMarkup(supplierPrice)).replace(/\./g, sep);
  return text.split(from).join(to);
}

const withMarkup = (n) => (n == null ? null : Math.ceil(Math.round(n * (1 + MARKUP / 100) * 100) / 100));

export function imagePath(url) {
  const hash = crypto.createHash('sha1').update(url).digest('hex').slice(0, 24);
  const ext = (url.match(/\.(webp|jpe?g|png|gif)(?:\?|$)/i)?.[1] ?? 'webp').toLowerCase();
  return { hash, path: `/img/${hash}.${ext}` };
}

// ---------- Guardado ----------

async function categoryId(db, name, parent) {
  const slug = parent ? `${parent.slug}-${slugify(name)}` : slugify(name);
  const { rows } = await db.query(
    `INSERT INTO categories (name, slug, parent_id) VALUES ($1, $2, $3)
     ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, parent_id = EXCLUDED.parent_id RETURNING id`,
    [name, slug, parent?.id ?? null]
  );
  return { id: rows[0].id, slug };
}

async function uniqueSlug(db, base, handle) {
  let slug = base || 'producto';
  for (let n = 2; ; n++) {
    const { rows } = await db.query('SELECT 1 FROM products WHERE slug = $1 AND source_handle <> $2', [slug, handle]);
    if (!rows.length) return slug;
    slug = `${base}-${n}`;
  }
}

/** Huella de lo que se leyó del proveedor (y de lo que cambia cómo se guarda). */
export function productHash(p) {
  const overrides = OVERRIDES.filter((o) => o.handle === p.handle);
  return crypto.createHash('sha1').update(JSON.stringify({ v: 1, p, MARKUP, overrides })).digest('hex');
}

/** Crea o actualiza un producto leído del proveedor. */
export async function upsertProduct(pool, p, lastmod) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const catNames = p.categories.map(cleanText).filter(Boolean);
    const cat = catNames[0] ? await categoryId(db, catNames[0], null) : null;
    const sub = cat && catNames[1] ? await categoryId(db, catNames[1], cat) : null;

    const imgs = p.images.map(imagePath);
    for (const [n, u] of p.images.entries()) {
      await db.query('INSERT INTO images (hash, url, path) VALUES ($1, $2, $3) ON CONFLICT (hash) DO UPDATE SET path = EXCLUDED.path', [imgs[n].hash, u, imgs[n].path]);
    }
    const warnings = [];
    const supplierPrice = p.variants[0]?.price;
    for (const o of OVERRIDES.filter((o) => o.handle === p.handle)) {
      const n = p.images.indexOf(o.image);
      if (n < 0) {
        warnings.push(`${cleanText(p.name)}: el proveedor cambió la foto que estaba editada (${o.file})`);
        continue;
      }
      imgs[n] = { ...imgs[n], path: `/overrides/${o.file}` };
      if (supplierPrice !== o.supplier_price) {
        warnings.push(`${cleanText(p.name)}: cambió el precio y la foto editada (${o.file}) muestra el precio viejo`);
      }
    }
    const pathFor = (u) => {
      if (!u) return null;
      const n = p.images.indexOf(u);
      return n >= 0 ? imgs[n].path : null;
    };

    const name = replaceSupplierPrice(cleanText(p.name) || p.name, supplierPrice);
    const brand = p.brand && !/scottie/i.test(p.brand) ? p.brand : null;
    const slug = await uniqueSlug(db, replaceSupplierPrice(slugify(p.handle), supplierPrice, '-'), p.handle);

    const { rows } = await db.query(
      `INSERT INTO products (slug, source_handle, source_lastmod, synced_at, name, brand, description_html, images, category_id, subcategory_id, option_names, active, source_hash)
       VALUES ($1,$2,$3,NOW(),$4,$5,$6,$7,$8,$9,$10,TRUE,$11)
       ON CONFLICT (source_handle) DO UPDATE SET slug = EXCLUDED.slug, source_lastmod = EXCLUDED.source_lastmod, synced_at = NOW(), source_hash = EXCLUDED.source_hash,
         name = EXCLUDED.name, brand = EXCLUDED.brand, description_html = EXCLUDED.description_html, images = EXCLUDED.images,
         category_id = EXCLUDED.category_id, subcategory_id = EXCLUDED.subcategory_id, option_names = EXCLUDED.option_names, active = TRUE
       RETURNING id, (xmax = 0) AS inserted`,
      [slug, p.handle, lastmod, name, brand, cleanDescription(p.description_html), imgs.map((x) => x.path), cat?.id ?? null, sub?.id ?? null, p.option_names.map(cleanText), productHash(p)]
    );
    const productId = rows[0].id;

    // Variantes: se actualizan en el lugar para no romper carritos abiertos.
    const { rows: existing } = await db.query('SELECT id, sku, options FROM variants WHERE product_id = $1', [productId]);
    const key = (sku, options) => `${sku ?? ''}|${options.join('/')}`;
    const byKey = new Map(existing.map((v) => [key(v.sku, v.options), v.id]));
    const keep = new Set();
    for (const v of p.variants) {
      const options = v.options.map(cleanText);
      const values = [v.sku, options, withMarkup(v.price), withMarkup(v.compare_at), v.price, v.available, pathFor(v.image_url)];
      const id = byKey.get(key(v.sku, options));
      if (id) {
        keep.add(id);
        await db.query(
          'UPDATE variants SET sku=$2, options=$3, price=$4, compare_at=$5, supplier_price=$6, available=$7, image=$8 WHERE id=$1',
          [id, ...values]
        );
      } else {
        const { rows: ins } = await db.query(
          `INSERT INTO variants (product_id, sku, options, price, compare_at, supplier_price, available, image)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
          [productId, ...values]
        );
        keep.add(ins[0].id);
      }
    }
    const remove = existing.map((v) => v.id).filter((id) => !keep.has(id));
    if (remove.length) await db.query('DELETE FROM variants WHERE id = ANY($1::int[])', [remove]);

    await db.query('COMMIT');
    return { result: rows[0].inserted ? 'nuevo' : 'actualizado', warnings };
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  } finally {
    db.release();
  }
}

/** Ejecuta fn sobre items con N tareas en paralelo. */
export async function runPool(items, n, fn) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const item = items[next++];
        await fn(item);
      }
    })
  );
}

// ---------- Revisión automática de fotos nuevas ----------
// Cada foto nueva o cambiada pasa por sync/editar_foto.py: si tiene el nombre del proveedor lo borra y si tiene
// montos con "$" les suma el recargo. Mientras no se revisa, la foto no se muestra. Si la edición no se puede
// verificar, la foto queda oculta y aparece en el panel /admin.

export function hasPhotoEditor() {
  const tess = spawnSync('tesseract', ['--version']).status === 0;
  const py = spawnSync('python3', ['-c', 'import cv2, PIL, numpy']).status === 0;
  return tess && py;
}

export async function processNewImages(pool, limit = 150) {
  const { rows } = await pool.query(
    `SELECT i.hash, i.url,
       (SELECT name FROM products p WHERE p.active AND i.path = ANY(p.images) LIMIT 1) AS product
     FROM images i
     WHERE i.status = 'pendiente' AND EXISTS (SELECT 1 FROM products p WHERE p.active AND i.path = ANY(p.images))
     ORDER BY i.hash LIMIT $1`,
    [limit]
  );
  const result = { revisadas: 0, editadas: [], fallidas: [] };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fotos-'));
  const script = path.join(ROOT, 'sync/editar_foto.py');
  await runPool(rows, 2, async (img) => {
    try {
      const res = await fetch(img.url, { signal: AbortSignal.timeout(60000) });
      if (!res.ok) return;
      const src = path.join(dir, `${img.hash}.src`);
      const dst = path.join(dir, `${img.hash}.webp`);
      fs.writeFileSync(src, Buffer.from(await res.arrayBuffer()));
      const run = spawnSync('python3', [script, src, dst, String(MARKUP)], { timeout: 180000, maxBuffer: 1024 * 1024 });
      const info = JSON.parse(run.stdout?.toString().trim().split('\n').pop() || '{"status":"fallo","motivo":"sin respuesta"}');
      const status = info.status === 'editada' ? 'editada' : info.status === 'sin_cambios' ? 'ok' : 'fallo';
      const edited = status === 'editada' ? fs.readFileSync(dst) : null;
      await pool.query(
        'UPDATE images SET status = $2, edited = $3, edit_info = $4, reviewed = FALSE, choice = NULL, updated_at = NOW() WHERE hash = $1',
        [img.hash, status, edited, info]
      );
      result.revisadas++;
      if (status === 'editada') result.editadas.push(img.product);
      if (status === 'fallo') result.fallidas.push(img.product);
    } catch {
      // queda pendiente y se reintenta en la próxima sincronización
    }
  });
  fs.rmSync(dir, { recursive: true, force: true });
  return result;
}
