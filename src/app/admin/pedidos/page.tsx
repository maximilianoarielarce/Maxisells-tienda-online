import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { query } from '@/lib/db';
import { formatARS } from '@/lib/format';
import { setOrderStatus } from '../actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Pedidos' };

type Order = {
  id: string; status: string; name: string; email: string; phone: string; dni: string | null; address: string; city: string;
  province: string; postal_code: string; notes: string | null; zone_name: string | null; shipping_cost: number | null;
  total: number; mp_payment_id: string | null; created_at: Date;
  items: { product_name: string; variant_label: string | null; sku: string | null; quantity: number; unit_price: number }[];
};

const STATUSES = ['pendiente', 'pagado', 'enviado', 'entregado', 'cancelado', 'rechazado', 'devuelto'];

export default async function Pedidos() {
  await requireAdmin();
  const orders = await query<Order>(`
    SELECT o.*, COALESCE(json_agg(json_build_object('product_name', i.product_name, 'variant_label', i.variant_label, 'sku', i.sku,
      'quantity', i.quantity, 'unit_price', i.unit_price) ORDER BY i.id) FILTER (WHERE i.id IS NOT NULL), '[]') AS items
    FROM orders o LEFT JOIN order_items i ON i.order_id = o.id
    WHERE o.status <> 'error'
    GROUP BY o.id ORDER BY o.created_at DESC LIMIT 200`);

  return (
    <div className="container section admin">
      <p><Link href="/admin">← Volver al panel</Link></p>
      <h1>Pedidos</h1>
      {orders.length === 0 && <p className="muted">Todavía no hay pedidos.</p>}
      {orders.map((o) => (
        <article key={o.id} className="form-card order">
          <div className="order-head">
            <strong>#{o.id.slice(0, 8).toUpperCase()}</strong>
            <span className={`status status-${o.status}`}>{o.status}</span>
            <span className="muted">{new Date(o.created_at).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', hourCycle: 'h23' })}</span>
          </div>
          <div className="order-grid">
            <div>
              <p><strong>{o.name}</strong>{o.dni ? ` · DNI ${o.dni}` : ''}</p>
              <p>{o.phone} · {o.email}</p>
              <p>{o.address}, {o.city}, {o.province} ({o.postal_code})</p>
              {o.notes && <p className="muted">Notas: {o.notes}</p>}
              {o.mp_payment_id && <p className="muted">Pago MP #{o.mp_payment_id}</p>}
            </div>
            <div>
              <ul className="summary-items">
                {o.items.map((i, n) => (
                  <li key={n}><span>{i.quantity} × {i.product_name}{i.variant_label ? ` (${i.variant_label})` : ''} {i.sku && <small className="muted">[{i.sku}]</small>}</span><span>{formatARS(i.unit_price * i.quantity)}</span></li>
                ))}
              </ul>
              <div className="summary-row"><span>Envío {o.zone_name ? `(${o.zone_name})` : ''}</span><span>{o.shipping_cost === null ? 'A coordinar' : formatARS(o.shipping_cost)}</span></div>
              <div className="summary-row total"><span>Total</span><strong>{formatARS(o.total)}</strong></div>
            </div>
          </div>
          <form action={setOrderStatus} className="inline-form">
            <input type="hidden" name="id" value={o.id} />
            <select name="status" defaultValue={o.status}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
            <button className="btn btn-small">Cambiar estado</button>
          </form>
        </article>
      ))}
    </div>
  );
}
