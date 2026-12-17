import Link from 'next/link';
import { notFound } from 'next/navigation';
import { query } from '@/lib/db';
import { syncPayment } from '@/lib/orders';
import { formatARS } from '@/lib/format';
import { whatsappLink } from '@/lib/site';
import ClearCart from '@/components/ClearCart';

export const dynamic = 'force-dynamic';

type Order = {
  id: string; status: string; name: string; total: number; shipping_cost: number | null; subtotal: number;
  address: string; city: string; province: string; postal_code: string;
};
type Item = { product_name: string; variant_label: string | null; quantity: number; unit_price: number };

const MESSAGES: Record<string, [string, string]> = {
  pagado: ['¡Gracias por tu compra!', 'Recibimos tu pago. Escribinos por WhatsApp para coordinar el envío (si no, te contactamos nosotros).'],
  pendiente: ['Tu pago está pendiente', 'Cuando Mercado Pago lo confirme, te avisamos.'],
  rechazado: ['El pago fue rechazado', 'Podés intentar de nuevo con otro medio de pago o escribirnos por WhatsApp.'],
  cancelado: ['El pago fue cancelado', 'Si fue un error, escribinos por WhatsApp.'],
  devuelto: ['El pago fue devuelto', 'Si tenés dudas, escribinos por WhatsApp.'],
  error: ['Hubo un problema con el pago', 'Escribinos por WhatsApp y lo resolvemos.'],
};

export default async function Pedido({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ payment_id?: string }> }) {
  const { id } = await params;
  const { payment_id } = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  if (payment_id && /^\d+$/.test(payment_id)) {
    try { await syncPayment(payment_id); } catch {}
  }
  const [order] = await query<Order>('SELECT id, status, name, total, shipping_cost, subtotal, address, city, province, postal_code FROM orders WHERE id = $1', [id]);
  if (!order) notFound();
  const items = await query<Item>('SELECT product_name, variant_label, quantity, unit_price FROM order_items WHERE order_id = $1 ORDER BY id', [id]);
  const [title, text] = MESSAGES[order.status] ?? MESSAGES.pendiente;
  const code = order.id.slice(0, 8).toUpperCase();
  const paid = order.status === 'pagado';
  const waText = paid
    ? [
        `Hola! Hice el pedido #${code} en MaxiSells y quiero coordinar el envío.`,
        ...items.map((i) => `- ${i.quantity} × ${i.product_name}${i.variant_label ? ` (${i.variant_label})` : ''}`),
        `Total pagado: ${formatARS(order.total)}`,
        `Nombre: ${order.name}`,
        `Dirección: ${order.address}, ${order.city}, ${order.province} (CP ${order.postal_code})`,
      ].join('\n')
    : `Hola! Hice el pedido #${code}`;

  return (
    <div className="container section narrow">
      {order.status === 'pagado' && <ClearCart />}
      <h1>{title}</h1>
      <p>{text}</p>
      {paid && (
        <p>
          <a className="btn btn-whatsapp" href={whatsappLink(waText)} target="_blank" rel="noopener noreferrer">Coordinar envío por WhatsApp</a>
        </p>
      )}
      <div className="form-card">
        <p><strong>Pedido #{code}</strong></p>
        <ul className="summary-items">
          {items.map((i, n) => (
            <li key={n}><span>{i.quantity} × {i.product_name}{i.variant_label ? ` (${i.variant_label})` : ''}</span><span>{formatARS(i.unit_price * i.quantity)}</span></li>
          ))}
        </ul>
        <div className="summary-row"><span>Envío</span><span>{order.shipping_cost === null ? 'A coordinar por WhatsApp' : formatARS(order.shipping_cost)}</span></div>
        <div className="summary-row total"><span>Total</span><strong>{formatARS(order.total)}</strong></div>
      </div>
      <p>
        {!paid && <><a className="btn btn-primary" href={whatsappLink(waText)} target="_blank" rel="noopener">Escribinos por WhatsApp</a>{' '}</>}
        <Link className="btn btn-ghost-dark" href="/productos">Seguir comprando</Link>
      </p>
    </div>
  );
}
