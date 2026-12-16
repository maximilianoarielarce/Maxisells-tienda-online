const API = 'https://api.mercadopago.com';

function token() {
  const t = process.env.MP_ACCESS_TOKEN;
  if (!t) throw new Error('Falta MP_ACCESS_TOKEN');
  return t;
}

export type PreferenceItem = { id: string; title: string; quantity: number; unit_price: number; picture_url?: string };

export async function createPreference(opts: {
  orderId: string;
  items: PreferenceItem[];
  payer: { name: string; email: string };
  baseUrl: string;
}) {
  const https = opts.baseUrl.startsWith('https://');
  const backUrl = `${opts.baseUrl}/pedido/${opts.orderId}`;
  const body: Record<string, unknown> = {
    items: opts.items.map((i) => ({ ...i, currency_id: 'ARS' })),
    payer: { name: opts.payer.name, email: opts.payer.email },
    external_reference: opts.orderId,
    back_urls: { success: backUrl, failure: backUrl, pending: backUrl },
    statement_descriptor: 'MAXISELLS',
  };
  if (https) {
    body.auto_return = 'approved';
    body.notification_url = `${opts.baseUrl}/api/mercadopago/webhook`;
  }
  const res = await fetch(`${API}/checkout/preferences`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json', 'X-Idempotency-Key': opts.orderId },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Mercado Pago respondió ${res.status}: ${await res.text()}`);
  const data = (await res.json()) as { id: string; init_point: string; sandbox_init_point: string };
  return data;
}

export type Payment = { id: number; status: string; external_reference: string | null; transaction_amount: number };

export async function getPayment(id: string): Promise<Payment | null> {
  const res = await fetch(`${API}/v1/payments/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${token()}` },
    cache: 'no-store',
  });
  if (!res.ok) return null;
  return (await res.json()) as Payment;
}

export const ORDER_STATUS: Record<string, string> = {
  approved: 'pagado',
  authorized: 'pagado',
  pending: 'pendiente',
  in_process: 'pendiente',
  in_mediation: 'pendiente',
  rejected: 'rechazado',
  cancelled: 'cancelado',
  refunded: 'devuelto',
  charged_back: 'devuelto',
};
