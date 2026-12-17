import { query } from './db';
import { getPayment, ORDER_STATUS } from './mercadopago';
import { notifyPaidOrder } from './notify';

const ALREADY_PAID = ['pagado', 'enviado', 'entregado'];

export async function syncPayment(paymentId: string) {
  const payment = await getPayment(paymentId);
  if (!payment || !payment.external_reference) return null;
  const status = ORDER_STATUS[payment.status] ?? 'pendiente';
  // "prev" bloquea la fila: si llegan dos avisos del mismo pago a la vez, el segundo
  // espera y ve el estado ya actualizado, así el aviso de venta sale una sola vez.
  const rows = await query<{ old_status: string; status: string }>(
    `UPDATE orders o SET status = $1, mp_payment_id = $2, mp_status = $3
     FROM (SELECT id, status AS old_status FROM orders WHERE id = $4 FOR UPDATE) prev
     WHERE o.id = prev.id AND (o.mp_payment_id IS NULL OR o.mp_payment_id = $2 OR $3 = 'approved')
     RETURNING prev.old_status, o.status`,
    [status, String(payment.id), payment.status, payment.external_reference]
  );
  const row = rows[0];
  if (row && row.status === 'pagado' && !ALREADY_PAID.includes(row.old_status)) {
    try {
      await notifyPaidOrder(payment.external_reference);
    } catch (e) {
      console.error('aviso de venta', e);
    }
  }
  return payment;
}
