import type { CategoryTree } from './catalog';

// Agrupación del menú principal (parecida a la del proveedor).
// Las categorías nuevas que no estén en ningún grupo van a "Hogar y jardín".
export const MENU_GROUPS = [
  { label: 'Electro', categories: ['Grandes electrodomésticos', 'Cocina', 'Climatización', 'Cuidado personal', 'Audio'] },
  { label: 'Tecnología', categories: ['Tecnología', 'Gamer'] },
  {
    label: 'Hogar y jardín',
    categories: ['Hogar y limpieza', 'Herramientas y jardín', 'Camping y mascotas', 'Deportes y fitness', 'Bebés', 'Cotillón y fiestas', 'Autos y motos'],
    fallback: true,
  },
];
// Categoría destacada con su propio botón en el menú
export const FEATURED_CATEGORY = 'Fuegos artificiales';

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export function buildMenu(tree: CategoryTree[]) {
  const featured = tree.find((c) => norm(c.name) === norm(FEATURED_CATEGORY)) ?? null;
  const used = new Set<number>(featured ? [featured.id] : []);
  const groups = MENU_GROUPS.map((g) => {
    const cats = g.categories
      .map((name) => tree.find((c) => norm(c.name) === norm(name)))
      .filter((c): c is CategoryTree => !!c);
    cats.forEach((c) => used.add(c.id));
    return { ...g, cats };
  });
  const fallback = groups.find((g) => g.fallback);
  for (const c of tree) if (!used.has(c.id) && fallback) fallback.cats.push(c);
  return { groups: groups.filter((g) => g.cats.length > 0), featured };
}
