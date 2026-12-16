'use client';

import Link from 'next/link';
import { useCart } from './CartProvider';

export default function CartLink() {
  const { count } = useCart();
  return (
    <Link href="/carrito" className="cart-link" aria-label="Carrito">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="9" cy="21" r="1" /><circle cx="20" cy="21" r="1" />
        <path d="M1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6" />
      </svg>
      <span>Carrito</span>
      {count > 0 && <span className="cart-badge">{count}</span>}
    </Link>
  );
}
