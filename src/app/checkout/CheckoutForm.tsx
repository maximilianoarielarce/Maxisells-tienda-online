'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useCart } from '@/components/CartProvider';
import { formatARS } from '@/lib/format';

export default function CheckoutForm({ provincias, costs }: { provincias: string[]; costs: Record<string, number | null> }) {
  const { items, subtotal, ready } = useCart();
  const [province, setProvince] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  if (!ready) return null;
  if (items.length === 0) {
    return <p>Tu carrito está vacío. <Link href="/productos">Ver productos</Link></p>;
  }

  const shipping = province ? costs[province] : undefined;
  const total = subtotal + (shipping ?? 0);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    setSending(true);
    const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customer: data, items: items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })) }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'No se pudo iniciar el pago');
      window.location.href = json.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar el pago');
      setSending(false);
    }
  }

  return (
    <form className="cart-layout" onSubmit={submit}>
      <div className="form-card">
        <h2>Tus datos</h2>
        <div className="form-grid">
          <label className="field"><span>Nombre y apellido</span><input name="name" required maxLength={100} autoComplete="name" /></label>
          <label className="field"><span>Email</span><input name="email" type="email" required maxLength={120} autoComplete="email" /></label>
          <label className="field"><span>Teléfono / WhatsApp</span><input name="phone" required maxLength={40} autoComplete="tel" /></label>
          <label className="field"><span>DNI</span><input name="dni" maxLength={15} inputMode="numeric" /></label>
        </div>
        <h2>Envío</h2>
        <div className="form-grid">
          <label className="field field-wide"><span>Dirección</span><input name="address" required maxLength={150} autoComplete="street-address" /></label>
          <label className="field"><span>Localidad</span><input name="city" required maxLength={80} /></label>
          <label className="field">
            <span>Provincia</span>
            <select name="province" required value={province} onChange={(e) => setProvince(e.target.value)}>
              <option value="">Elegí tu provincia</option>
              {provincias.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
          <label className="field"><span>Código postal</span><input name="postal_code" required maxLength={10} autoComplete="postal-code" /></label>
          <label className="field field-wide"><span>Notas (opcional)</span><textarea name="notes" maxLength={500} rows={2} /></label>
        </div>
      </div>

      <aside className="summary">
        <h2>Resumen</h2>
        <ul className="summary-items">
          {items.map((i) => (
            <li key={i.variantId}><span>{i.quantity} × {i.name}{i.label ? ` (${i.label})` : ''}</span><span>{formatARS(i.price * i.quantity)}</span></li>
          ))}
        </ul>
        <div className="summary-row"><span>Subtotal</span><span>{formatARS(subtotal)}</span></div>
        <div className="summary-row">
          <span>Envío</span>
          <span>{shipping === undefined ? 'Elegí tu provincia' : shipping === null ? 'A coordinar por WhatsApp' : shipping === 0 ? 'Gratis' : formatARS(shipping)}</span>
        </div>
        {shipping === null && <p className="muted">Te contactamos por WhatsApp para coordinar el costo del envío.</p>}
        <div className="summary-row total"><span>Total</span><strong>{formatARS(total)}</strong></div>
        {error && <p className="error">{error}</p>}
        <button type="submit" className="btn btn-primary btn-block" disabled={sending}>
          {sending ? 'Redirigiendo...' : 'Pagar con Mercado Pago'}
        </button>
      </aside>
    </form>
  );
}
