import { query } from './db';
import { getPayment, ORDER_STATUS } from './mercadopago';

export async function syncPayment(paymentId: string) {
  const payment = await getPayment(paymentId);
  if (!payment || !payment.external_reference) return null;
  const status = ORDER_STATUS[payment.status] ?? 'pendiente';
  await query(
    `UPDATE orders SET status = $1, mp_payment_id = $2, mp_status = $3
     WHERE id = $4 AND (mp_payment_id IS NULL OR mp_payment_id = $2 OR $3 = 'approved')`,
    [status, String(payment.id), payment.status, payment.external_reference]
  );
  return payment;
}
