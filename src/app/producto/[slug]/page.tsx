import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import Gallery from '@/components/Gallery';
import AddToCart from '@/components/AddToCart';
import ProductCard from '@/components/ProductCard';
import { getProduct, relatedProducts } from '@/lib/catalog';
import { getCotizacion } from '@/lib/settings';
import { garantiaMeses } from '@/lib/site';

export const dynamic = 'force-dynamic';

type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const p = await getProduct((await params).slug);
  return { title: p?.name ?? 'Producto' };
}

export default async function ProductPage({ params }: { params: Params }) {
  const p = await getProduct((await params).slug);
  if (!p) notFound();
  const [cotizacion, related] = await Promise.all([getCotizacion(), relatedProducts(p.id)]);

  return (
    <div className="container section">
      <nav className="breadcrumb">
        <Link href="/">Inicio</Link>
        {p.category_slug && <> / <Link href={`/productos?categoria=${p.category_slug}`}>{p.category_name}</Link></>}
        {p.subcategory_slug && <> / <Link href={`/productos?categoria=${p.subcategory_slug}`}>{p.subcategory_name}</Link></>}
      </nav>

      <div className="product">
        <Gallery images={p.images} name={p.name} />
        <div className="product-info">
          {p.brand && <span className="card-brand">{p.brand}</span>}
          <h1>{p.name}</h1>
          <AddToCart slug={p.slug} name={p.name} image={p.images[0] ?? null} optionNames={p.option_names} variants={p.variants} cotizacion={cotizacion} />
          <ul className="perks">
            <li>✓ Garantía oficial de la marca por {garantiaMeses(p.category_name)} meses</li>
            <li>✓ Envíos a todo el país</li>
            <li>✓ Pagá con Mercado Pago</li>
          </ul>
        </div>
      </div>

      {p.description_html && (
        <section className="description">
          <h2>Descripción</h2>
          <div dangerouslySetInnerHTML={{ __html: p.description_html }} />
        </section>
      )}

      {related.length > 0 && (
        <section className="section">
          <h2>También te puede interesar</h2>
          <div className="grid">
            {related.map((r) => <ProductCard key={r.id} p={r} cotizacion={cotizacion} />)}
          </div>
        </section>
      )}
    </div>
  );
}
