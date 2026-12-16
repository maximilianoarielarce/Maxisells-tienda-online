CREATE TABLE IF NOT EXISTS categories (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  parent_id INTEGER REFERENCES categories(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS products (
  id SERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  source_handle TEXT NOT NULL UNIQUE,
  source_lastmod TEXT,
  synced_at TIMESTAMPTZ,
  name TEXT NOT NULL,
  brand TEXT,
  description_html TEXT NOT NULL DEFAULT '',
  images TEXT[] NOT NULL DEFAULT '{}',
  category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  subcategory_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  option_names TEXT[] NOT NULL DEFAULT '{}',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Huella del producto leído del proveedor: si no cambió, la sincronización no lo vuelve a guardar.
ALTER TABLE products ADD COLUMN IF NOT EXISTS source_hash TEXT;
CREATE INDEX IF NOT EXISTS products_category_idx ON products(category_id);
CREATE INDEX IF NOT EXISTS products_subcategory_idx ON products(subcategory_id);

CREATE TABLE IF NOT EXISTS variants (
  id SERIAL PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  sku TEXT,
  options TEXT[] NOT NULL DEFAULT '{}',
  price INTEGER NOT NULL,
  compare_at INTEGER,
  supplier_price NUMERIC(14,2),
  available BOOLEAN NOT NULL DEFAULT TRUE,
  image TEXT
);
CREATE INDEX IF NOT EXISTS variants_product_idx ON variants(product_id);

CREATE TABLE IF NOT EXISTS images (
  hash TEXT PRIMARY KEY,
  url TEXT NOT NULL
);
-- Revisión automática de fotos nuevas: se borra el nombre del proveedor y se ajustan los precios escritos.
--   status: pendiente (todavía no revisada, no se muestra) | ok (sin cambios) | editada | fallo (no se muestra)
--   choice: lo que elegiste en el panel: NULL (automático) | original | oculta
ALTER TABLE images ADD COLUMN IF NOT EXISTS path TEXT;
ALTER TABLE images ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pendiente';
ALTER TABLE images ADD COLUMN IF NOT EXISTS edited BYTEA;
ALTER TABLE images ADD COLUMN IF NOT EXISTS edit_info JSONB;
ALTER TABLE images ADD COLUMN IF NOT EXISTS reviewed BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE images ADD COLUMN IF NOT EXISTS choice TEXT;
ALTER TABLE images ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS images_path_idx ON images(path);

CREATE TABLE IF NOT EXISTS sync_log (
  id SERIAL PRIMARY KEY,
  mode TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ,
  ok BOOLEAN,
  summary TEXT
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS shipping_zones (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  provinces TEXT[] NOT NULL,
  cost INTEGER,
  position INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'pendiente',
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  dni TEXT,
  address TEXT NOT NULL,
  city TEXT NOT NULL,
  province TEXT NOT NULL,
  postal_code TEXT NOT NULL,
  notes TEXT,
  zone_name TEXT,
  shipping_cost INTEGER,
  subtotal INTEGER NOT NULL,
  total INTEGER NOT NULL,
  mp_preference_id TEXT,
  mp_payment_id TEXT,
  mp_status TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_items (
  id SERIAL PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  variant_id INTEGER,
  product_slug TEXT,
  product_name TEXT NOT NULL,
  variant_label TEXT,
  sku TEXT,
  unit_price INTEGER NOT NULL,
  quantity INTEGER NOT NULL
);

CREATE OR REPLACE FUNCTION unaccent_lower(t TEXT) RETURNS TEXT AS $$
  SELECT translate(lower(t), 'áéíóúüñàèìòùâêîôûç', 'aeiouunaeiouuaeiouc')
$$ LANGUAGE sql IMMUTABLE;

-- Fotos visibles de un producto: saca las pendientes, las que fallaron y las que ocultaste;
-- a las editadas les cambia la dirección para que se sirva la versión editada.
CREATE OR REPLACE FUNCTION visible_images(imgs TEXT[]) RETURNS TEXT[] AS $$
  SELECT COALESCE(array_agg(
           CASE WHEN i.status = 'editada' AND i.choice IS NULL THEN regexp_replace(t.x, '\.(\w+)$', '-e.\1') ELSE t.x END
           ORDER BY t.o), '{}')
  FROM unnest(imgs) WITH ORDINALITY AS t(x, o)
  LEFT JOIN images i ON i.path = t.x
  WHERE t.x IS NOT NULL AND (
    i.hash IS NULL
    OR (i.choice IS DISTINCT FROM 'oculta' AND (i.status IN ('ok', 'editada') OR (i.status = 'fallo' AND i.choice = 'original')))
  )
$$ LANGUAGE sql STABLE;
