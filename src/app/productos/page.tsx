import Link from 'next/link';
import type { Metadata } from 'next';
import ProductCard from '@/components/ProductCard';
import { getCategoryBySlug, getCategoryTree, listProducts } from '@/lib/catalog';
import { getCotizacion } from '@/lib/settings';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Productos' };

type SP = Promise<{ q?: string; categoria?: string; orden?: string; pagina?: string; ofertas?: string }>;

export default async function Productos({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const q = (sp.q ?? '').slice(0, 80);
  const category = sp.categoria ? await getCategoryBySlug(sp.categoria) : null;
  const [tree, result, cotizacion] = await Promise.all([
    getCategoryTree(),
    listProducts({ q, categoryId: category?.id, sort: sp.orden, page: Number(sp.pagina) || 1, offers: sp.ofertas === '1' }),
    getCotizacion(),
  ]);
  const parent = category?.parent_id ? tree.find((t) => t.id === category.parent_id) : tree.find((t) => t.id === category?.id);

  const link = (changes: Record<string, string | undefined>) => {
    const params = new URLSearchParams();
    const merged = { q: q || undefined, categoria: sp.categoria, ofertas: sp.ofertas, orden: sp.orden, pagina: sp.pagina, ...changes };
    for (const [k, v] of Object.entries(merged)) if (v) params.set(k, v);
    const s = params.toString();
    return `/productos${s ? `?${s}` : ''}`;
  };

  const title = q ? `Resultados para "${q}"` : category ? category.name : sp.ofertas === '1' ? 'Ofertas' : 'Todos los productos';

  return (
    <div className="container catalog">
      <aside className="sidebar">
        {parent ? (
          <>
            <Link href={link({ categoria: parent.slug, pagina: undefined })} className={`side-title ${category?.id === parent.id ? 'active' : ''}`}>
              {parent.name} <small>({parent.count})</small>
            </Link>
            <SideList
              items={parent.children.map((c) => ({ key: c.id, href: link({ categoria: c.slug, pagina: undefined }), label: c.name, count: c.count, active: category?.id === c.id }))}
            />
            <Link href={link({ categoria: undefined, pagina: undefined })} className="side-back">← Todas las categorías</Link>
          </>
        ) : (
          <>
            <span className="side-title">Categorías</span>
            <SideList
              items={tree.map((t) => ({ key: t.id, href: link({ categoria: t.slug, pagina: undefined }), label: t.name, count: t.count, active: false }))}
            />
          </>
        )}
      </aside>

      <section>
        <div className="catalog-head">
          <div>
            {parent && category && parent.id !== category.id && (
              <Link href={link({ categoria: parent.slug, pagina: undefined })} className="crumb">{parent.name}</Link>
            )}
            <h1>{title}</h1>
            <p className="muted">{result.total} productos</p>
          </div>
          <form action="/productos" className="sort">
            {q && <input type="hidden" name="q" value={q} />}
            {sp.categoria && <input type="hidden" name="categoria" value={sp.categoria} />}
            <select name="orden" defaultValue={sp.orden ?? ''} aria-label="Ordenar">
              <option value="">Destacados</option>
              <option value="precio-asc">Menor precio</option>
              <option value="precio-desc">Mayor precio</option>
              <option value="nombre">Nombre</option>
            </select>
            <button type="submit" className="btn btn-small">Ordenar</button>
          </form>
        </div>

        {result.products.length === 0 ? (
          <p className="empty">No encontramos productos. Probá con otra búsqueda.</p>
        ) : (
          <div className="grid">
            {result.products.map((p) => <ProductCard key={p.id} p={p} cotizacion={cotizacion} />)}
          </div>
        )}

        {result.pages > 1 && (
          <nav className="pager" aria-label="Páginas">
            {result.page > 1 && <Link href={link({ pagina: String(result.page - 1) })}>← Anterior</Link>}
            <span>Página {result.page} de {result.pages}</span>
            {result.page < result.pages && <Link href={link({ pagina: String(result.page + 1) })}>Siguiente →</Link>}
          </nav>
        )}
      </section>
    </div>
  );
}

type SideItem = { key: number; href: string; label: string; count: number; active: boolean };

// Lista de la columna izquierda: muestra 8 y el resto con "Ver más", como en la web del proveedor.
function SideList({ items }: { items: SideItem[] }) {
  const row = (i: SideItem) => (
    <li key={i.key}>
      <Link href={i.href} className={i.active ? 'active' : ''}>{i.label} <small>({i.count})</small></Link>
    </li>
  );
  const first = items.slice(0, 8);
  const rest = items.slice(8);
  const openRest = rest.some((i) => i.active);
  return (
    <>
      <ul className="side-list">{first.map(row)}</ul>
      {rest.length > 0 && (
        <details className="side-more" open={openRest}>
          <summary>Ver más</summary>
          <ul className="side-list">{rest.map(row)}</ul>
        </details>
      )}
    </>
  );
}
