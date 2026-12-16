import Link from 'next/link';
import ProductCard from '@/components/ProductCard';
import { featuredProducts, getCategoryTree } from '@/lib/catalog';
import { getCotizacion } from '@/lib/settings';


export const dynamic = 'force-dynamic';

export default async function Home() {
  const [categories, featured, cotizacion] = await Promise.all([getCategoryTree(), featuredProducts(8), getCotizacion()]);
  return (
    <>
      <section className="hero">
        <div className="container hero-inner">
          <img src="/logo.svg" alt="" width={88} height={88} />
          <div>
            <h1>Todo lo que necesitás, al mejor precio</h1>
            <p>Electro, tecnología, hogar y mucho más. Envíos a todo el país y garantía oficial de la marca en todos los productos.</p>
            <div className="hero-actions">
              <Link href="/productos" className="btn btn-primary">Ver productos</Link>
            </div>
          </div>
        </div>
      </section>

      <section className="container section">
        <h2>Categorías</h2>
        <div className="cat-grid">
          {categories.map((c) => (
            <Link key={c.id} href={`/productos?categoria=${c.slug}`} className="cat-tile">
              <div className="cat-img">{c.image && <img src={c.image} alt="" loading="lazy" />}</div>
              <span>{c.name}</span>
              <small>{c.count} productos</small>
            </Link>
          ))}
        </div>
      </section>

      {featured.length > 0 && (
        <section className="container section">
          <h2>Destacados</h2>
          <div className="grid">
            {featured.map((p, i) => <ProductCard key={p.id} p={p} cotizacion={cotizacion} priority={i === 0} />)}
          </div>
        </section>
      )}
    </>
  );
}
