// Crea las tablas y hace la carga inicial desde data/catalogo.json.
// Después, la sincronización (sync/run.mjs) mantiene todo al día con el proveedor.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPool, upsertProduct, runPool } from '../sync/lib.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pool = createPool();
await pool.query(fs.readFileSync(path.join(root, 'db/schema.sql'), 'utf8'));

const ZONES = [
  ['CABA', ['Ciudad Autónoma de Buenos Aires']],
  ['Provincia de Buenos Aires', ['Buenos Aires']],
  ['Centro', ['Córdoba', 'Santa Fe', 'Entre Ríos', 'La Pampa']],
  ['Cuyo', ['Mendoza', 'San Juan', 'San Luis']],
  ['Norte', ['Jujuy', 'Salta', 'Tucumán', 'Catamarca', 'La Rioja', 'Santiago del Estero', 'Chaco', 'Formosa', 'Corrientes', 'Misiones']],
  ['Patagonia', ['Neuquén', 'Río Negro', 'Chubut', 'Santa Cruz', 'Tierra del Fuego']],
];
const { rows: zc } = await pool.query('SELECT COUNT(*)::int AS n FROM shipping_zones');
if (zc[0].n === 0) {
  for (const [i, [name, provinces]] of ZONES.entries()) {
    await pool.query('INSERT INTO shipping_zones (name, provinces, cost, position) VALUES ($1, $2, NULL, $3)', [name, provinces, i]);
  }
}

// Carga inicial desde data/catalogo.json. Si una carga anterior quedó cortada, completa solo lo que falta.
const { rows: existing } = await pool.query('SELECT source_handle FROM products');
const have = new Set(existing.map((r) => r.source_handle));
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'data/catalogo.json'), 'utf8'));
const missing = catalog.filter((p) => !have.has(p.handle));
if (missing.length === 0) {
  console.log(`Tablas al día. Ya están los ${have.size} productos: la sincronización se encarga de mantenerlos.`);
} else {
  if (have.size > 0) console.log(`Ya había ${have.size} productos cargados. Faltan ${missing.length}, los cargo ahora...`);
  let n = 0;
  await runPool(missing, 4, async (p) => {
    await upsertProduct(pool, p, p.lastmod ?? null);
    if (++n % 500 === 0) console.log(`${n} de ${missing.length} productos...`);
  });
  // Las fotos del catálogo inicial ya se revisaron: solo se procesan las que vengan después.
  await pool.query("UPDATE images SET status = 'ok' WHERE status = 'pendiente'");
  console.log(`Listo: ${have.size + n} productos cargados. Corré "npm run sync:rapida" para traer los cambios desde esta copia.`);
}
await pool.end();
