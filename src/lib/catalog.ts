import { query } from './db';

export type Category = { id: number; name: string; slug: string; parent_id: number | null; count: number; image: string | null };
export type CategoryTree = Category & { children: Category[] };

export async function getCategoryTree(): Promise<CategoryTree[]> {
  const rows = await query<Category>(`
    SELECT c.id, c.name, c.slug, c.parent_id,
      (SELECT COUNT(*)::int FROM products p WHERE p.active AND (p.category_id = c.id OR p.subcategory_id = c.id)) AS count,
      (SELECT (visible_images(p.images))[1] FROM products p
         WHERE p.active AND (p.category_id = c.id OR p.subcategory_id = c.id) AND cardinality(visible_images(p.images)) > 0
           AND EXISTS (SELECT 1 FROM variants v WHERE v.product_id = p.id AND v.available)
         ORDER BY p.id LIMIT 1) AS image
    FROM categories c ORDER BY c.name`);
  const tops = rows.filter((c) => !c.parent_id && c.count > 0);
  return tops
    .map((t) => ({ ...t, children: rows.filter((c) => c.parent_id === t.id && c.count > 0) }))
    .sort((a, b) => b.count - a.count);
}

export async function getCategoryBySlug(slug: string) {
  const rows = await query<Category>('SELECT id, name, slug, parent_id, 0 AS count, NULL AS image FROM categories WHERE slug = $1', [slug]);
  return rows[0] ?? null;
}

export type ProductCardData = {
  id: number;
  slug: string;
  name: string;
  brand: string | null;
  image: string | null;
  price: number;
  compare_at: number | null;
  available: boolean;
};

const CARD_SELECT = `
  SELECT p.id, p.slug, p.name, p.brand, (visible_images(p.images))[1] AS image,
    MIN(v.price)::int AS price,
    MAX(v.compare_at)::int AS compare_at,
    BOOL_OR(v.available) AS available
  FROM products p JOIN variants v ON v.product_id = p.id`;

export const PAGE_SIZE = 24;

export async function listProducts(opts: { q?: string; categoryId?: number; sort?: string; page?: number; offers?: boolean }) {
  const where: string[] = ['p.active'];
  const params: unknown[] = [];
  if (opts.categoryId) {
    params.push(opts.categoryId);
    where.push(`(p.category_id = $${params.length} OR p.subcategory_id = $${params.length})`);
  }
  if (opts.offers) {
    where.push('EXISTS (SELECT 1 FROM variants ov WHERE ov.product_id = p.id AND ov.available AND ov.compare_at > ov.price)');
  }
  if (opts.q) {
    for (const word of opts.q.trim().split(/\s+/).slice(0, 6)) {
      params.push(`%${word}%`);
      where.push(`(unaccent_lower(p.name) LIKE unaccent_lower($${params.length}) OR unaccent_lower(coalesce(p.brand,'')) LIKE unaccent_lower($${params.length}))`);
    }
  }
  const order =
    opts.sort === 'precio-asc' ? 'available DESC, price ASC' :
    opts.sort === 'precio-desc' ? 'available DESC, price DESC' :
    opts.sort === 'nombre' ? 'available DESC, name ASC' :
    'available DESC, id ASC';
  const page = Math.max(1, opts.page ?? 1);
  const whereSql = where.join(' AND ');
  const [rows, total] = await Promise.all([
    query<ProductCardData>(
      `SELECT * FROM (${CARD_SELECT} WHERE ${whereSql} GROUP BY p.id) t ORDER BY ${order} LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`,
      params
    ),
    query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM products p WHERE ${whereSql}`, params),
  ]);
  return { products: rows, total: total[0].n, page, pages: Math.max(1, Math.ceil(total[0].n / PAGE_SIZE)) };
}

export async function featuredProducts(limit = 8) {
  return query<ProductCardData>(
    `SELECT * FROM (
       SELECT DISTINCT ON (p.category_id) t.* FROM (${CARD_SELECT} WHERE p.active GROUP BY p.id) t
       JOIN products p ON p.id = t.id
       WHERE t.available AND t.image IS NOT NULL
       ORDER BY p.category_id, t.compare_at IS NULL, t.id
     ) f ORDER BY f.id LIMIT $1`,
    [limit]
  );
}

export type Variant = { id: number; options: string[]; price: number; compare_at: number | null; available: boolean; image: string | null };
export type Product = {
  id: number;
  slug: string;
  name: string;
  brand: string | null;
  description_html: string;
  images: string[];
  option_names: string[];
  category_name: string | null;
  category_slug: string | null;
  subcategory_name: string | null;
  subcategory_slug: string | null;
  variants: Variant[];
};

export async function getProduct(slug: string): Promise<Product | null> {
  const rows = await query<Omit<Product, 'variants'>>(
    `SELECT p.id, p.slug, p.name, p.brand, p.description_html, visible_images(p.images) AS images, p.option_names,
       c.name AS category_name, c.slug AS category_slug, s.name AS subcategory_name, s.slug AS subcategory_slug
     FROM products p
     LEFT JOIN categories c ON c.id = p.category_id
     LEFT JOIN categories s ON s.id = p.subcategory_id
     WHERE p.slug = $1 AND p.active`,
    [slug]
  );
  if (!rows[0]) return null;
  const variants = await query<Variant>(
    `SELECT id, options, price, compare_at, available,
       (visible_images(ARRAY[image]))[1] AS image
     FROM variants WHERE product_id = $1 ORDER BY id`,
    [rows[0].id]
  );
  return { ...rows[0], variants };
}

export async function relatedProducts(productId: number, limit = 4) {
  return query<ProductCardData>(
    `${CARD_SELECT}
     WHERE p.active AND p.id <> $1 AND p.subcategory_id = (SELECT subcategory_id FROM products WHERE id = $1)
     GROUP BY p.id HAVING BOOL_OR(v.available) ORDER BY p.id LIMIT $2`,
    [productId, limit]
  );
}
