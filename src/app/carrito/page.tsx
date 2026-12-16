'use client';

import Link from 'next/link';
import { useCart, MAX_QTY } from '@/components/CartProvider';
import { formatARS } from '@/lib/format';

export default function Carrito() {
  const { items, subtotal, setQuantity, remove, ready } = useCart();

  if (!ready) return <div className="container section" />;

  if (items.length === 0) {
    return (
      <div className="container section center">
        <h1>Tu carrito está vacío</h1>
        <p><Link href="/productos" className="btn btn-primary">Ver productos</Link></p>
      </div>
    );
  }

  return (
    <div className="container section">
      <h1>Carrito</h1>
      <div className="cart-layout">
        <ul className="cart-list">
          {items.map((i) => (
            <li key={i.variantId} className="cart-item">
              <Link href={`/producto/${i.slug}`} className="cart-thumb">
                {i.image ? <img src={i.image} alt="" /> : null}
              </Link>
              <div className="cart-desc">
                <Link href={`/producto/${i.slug}`}>{i.name}</Link>
                {i.label && <small>{i.label}</small>}
                <span>{formatARS(i.price)}</span>
              </div>
              <input
                type="number" min={1} max={MAX_QTY} value={i.quantity} aria-label="Cantidad"
                onChange={(e) => setQuantity(i.variantId, Number(e.target.value) || 1)}
              />
              <strong>{formatARS(i.price * i.quantity)}</strong>
              <button type="button" className="link-btn" onClick={() => remove(i.variantId)}>Quitar</button>
            </li>
          ))}
        </ul>
        <aside className="summary">
          <div className="summary-row"><span>Subtotal</span><strong>{formatARS(subtotal)}</strong></div>
          <p className="muted">El envío se calcula en el siguiente paso según tu provincia.</p>
          <Link href="/checkout" className="btn btn-primary btn-block">Continuar compra</Link>
          <Link href="/productos" className="btn btn-ghost-dark btn-block">Seguir comprando</Link>
        </aside>
      </div>
    </div>
  );
}
