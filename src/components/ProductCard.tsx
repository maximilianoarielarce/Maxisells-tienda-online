import Link from 'next/link';
import Price from './Price';
import type { ProductCardData } from '@/lib/catalog';

export default function ProductCard({ p, cotizacion, priority }: { p: ProductCardData; cotizacion: number | null; priority?: boolean }) {
  const off = p.compare_at && p.compare_at > p.price ? Math.round((1 - p.price / p.compare_at) * 100) : 0;
  return (
    <Link href={`/producto/${p.slug}`} className={p.available ? 'card' : 'card card-out'}>
      <div className="card-img">
        {p.image ? <img src={p.image} alt={p.name} loading={priority ? 'eager' : 'lazy'} fetchPriority={priority ? 'high' : undefined} /> : <div className="no-img">Sin foto</div>}
        {!p.available && <span className="tag tag-out">Sin stock</span>}
        {p.available && off > 0 && <span className="tag">{off}% OFF</span>}
      </div>
      <div className="card-body">
        {p.brand && <span className="card-brand">{p.brand}</span>}
        <h3>{p.name}</h3>
        <Price price={p.price} compareAt={p.compare_at} cotizacion={cotizacion} />
      </div>
    </Link>
  );
}
