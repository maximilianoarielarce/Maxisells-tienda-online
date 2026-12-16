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

-- Guarda un producto leído del proveedor en un solo paso (categorías, fotos, producto y variantes).
-- La sincronización le manda todo armado en un JSON; así hace un solo viaje a la base por producto.
CREATE OR REPLACE FUNCTION upsert_product(d JSONB) RETURNS JSONB AS $$
DECLARE
  cat_id INTEGER;
  sub_id INTEGER;
  pid INTEGER;
  was_inserted BOOLEAN;
  s TEXT;
  n INTEGER := 2;
BEGIN
  IF jsonb_typeof(d->'cat') = 'object' THEN
    INSERT INTO categories (name, slug, parent_id) VALUES (d->'cat'->>'name', d->'cat'->>'slug', NULL)
    ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, parent_id = NULL RETURNING id INTO cat_id;
    IF jsonb_typeof(d->'sub') = 'object' THEN
      INSERT INTO categories (name, slug, parent_id) VALUES (d->'sub'->>'name', d->'sub'->>'slug', cat_id)
      ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, parent_id = EXCLUDED.parent_id RETURNING id INTO sub_id;
    END IF;
  END IF;

  INSERT INTO images (hash, url, path)
  SELECT x->>'hash', x->>'url', x->>'path' FROM jsonb_array_elements(d->'images') x
  ON CONFLICT (hash) DO UPDATE SET path = EXCLUDED.path;

  s := COALESCE(NULLIF(d->>'slug', ''), 'producto');
  WHILE EXISTS (SELECT 1 FROM products WHERE slug = s AND source_handle <> d->>'handle') LOOP
    s := COALESCE(NULLIF(d->>'slug', ''), 'producto') || '-' || n;
    n := n + 1;
  END LOOP;

  INSERT INTO products (slug, source_handle, source_lastmod, synced_at, name, brand, description_html, images,
                        category_id, subcategory_id, option_names, active, source_hash)
  VALUES (s, d->>'handle', d->>'lastmod', NOW(), d->>'name', d->>'brand', d->>'description',
          ARRAY(SELECT jsonb_array_elements_text(d->'product_images')), cat_id, sub_id,
          ARRAY(SELECT jsonb_array_elements_text(d->'option_names')), TRUE, d->>'hash')
  ON CONFLICT (source_handle) DO UPDATE SET slug = EXCLUDED.slug, source_lastmod = EXCLUDED.source_lastmod, synced_at = NOW(),
    source_hash = EXCLUDED.source_hash, name = EXCLUDED.name, brand = EXCLUDED.brand, description_html = EXCLUDED.description_html,
    images = EXCLUDED.images, category_id = EXCLUDED.category_id, subcategory_id = EXCLUDED.subcategory_id,
    option_names = EXCLUDED.option_names, active = TRUE
  RETURNING id, (xmax = 0) INTO pid, was_inserted;

  -- Variantes: se actualizan en el lugar (por SKU + opciones) para no romper carritos abiertos.
  WITH inc AS (
    SELECT DISTINCT ON (x->>'key') x->>'key' AS k, x->>'sku' AS sku, ARRAY(SELECT jsonb_array_elements_text(x->'options')) AS options,
           (x->>'price')::INTEGER AS price, (x->>'compare_at')::INTEGER AS compare_at, (x->>'supplier_price')::NUMERIC AS supplier_price,
           (x->>'available')::BOOLEAN AS available, x->>'image' AS image
    FROM jsonb_array_elements(d->'variants') x
  )
  DELETE FROM variants v WHERE v.product_id = pid
    AND NOT EXISTS (SELECT 1 FROM inc i WHERE i.k = COALESCE(v.sku, '') || '|' || array_to_string(v.options, '/'));

  WITH inc AS (
    SELECT DISTINCT ON (x->>'key') x->>'key' AS k, x->>'sku' AS sku, ARRAY(SELECT jsonb_array_elements_text(x->'options')) AS options,
           (x->>'price')::INTEGER AS price, (x->>'compare_at')::INTEGER AS compare_at, (x->>'supplier_price')::NUMERIC AS supplier_price,
           (x->>'available')::BOOLEAN AS available, x->>'image' AS image
    FROM jsonb_array_elements(d->'variants') x
  )
  UPDATE variants v SET sku = i.sku, options = i.options, price = i.price, compare_at = i.compare_at,
         supplier_price = i.supplier_price, available = i.available, image = i.image
    FROM inc i WHERE v.product_id = pid AND i.k = COALESCE(v.sku, '') || '|' || array_to_string(v.options, '/');

  WITH inc AS (
    SELECT DISTINCT ON (x->>'key') x->>'key' AS k, x->>'sku' AS sku, ARRAY(SELECT jsonb_array_elements_text(x->'options')) AS options,
           (x->>'price')::INTEGER AS price, (x->>'compare_at')::INTEGER AS compare_at, (x->>'supplier_price')::NUMERIC AS supplier_price,
           (x->>'available')::BOOLEAN AS available, x->>'image' AS image
    FROM jsonb_array_elements(d->'variants') x
  )
  INSERT INTO variants (product_id, sku, options, price, compare_at, supplier_price, available, image)
  SELECT pid, i.sku, i.options, i.price, i.compare_at, i.supplier_price, i.available, i.image FROM inc i
  WHERE NOT EXISTS (SELECT 1 FROM variants v WHERE v.product_id = pid AND COALESCE(v.sku, '') || '|' || array_to_string(v.options, '/') = i.k);

  RETURN jsonb_build_object('id', pid, 'inserted', was_inserted);
END
$$ LANGUAGE plpgsql;
