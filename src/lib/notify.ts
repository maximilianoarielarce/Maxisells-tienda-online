import { query } from './db';
import { formatARS } from './format';

// Avisos de venta nueva para el dueño de la tienda, por Telegram y por email.
// Variables de entorno:
//   TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID         -> aviso por Telegram
//   RESEND_API_KEY, NOTIFY_EMAIL                 -> aviso por email (Resend)
//   NOTIFY_EMAIL_FROM (opcional)                 -> remitente; por defecto el de prueba de Resend
// Si faltan las variables de un canal, ese aviso no se manda.

type OrderRow = {
  id: string; name: string; email: string; phone: string; dni: string | null; address: string; city: string;
  province: string; postal_code: string; notes: string | null; shipping_cost: number | null; total: number;
};
type ItemRow = { product_name: string; variant_label: string | null; sku: string | null; quantity: number; unit_price: number };

// Arma el número para wa.me a partir de un teléfono argentino escrito a mano.
export function waNumber(phone: string): string | null {
  let d = phone.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('54')) d = d.slice(2);
  if (d.startsWith('9')) d = d.slice(1);
  if (d.startsWith('0')) d = d.slice(1);
  if (d.length === 12) {
    for (const n of [2, 3, 4]) {
      if (d.slice(n, n + 2) === '15') { d = d.slice(0, n) + d.slice(n + 2); break; }
    }
  }
  return d.length === 10 ? `549${d}` : null;
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

async function sendTelegram(text: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return;
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
  });
  if (!res.ok) throw new Error(`Telegram respondió ${res.status}: ${await res.text()}`);
}

async function sendEmail(subject: string, text: string, html: string) {
  const key = process.env.RESEND_API_KEY;
  const to = process.env.NOTIFY_EMAIL;
  if (!key || !to) return;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.NOTIFY_EMAIL_FROM || 'MaxiSells <onboarding@resend.dev>',
      to: to.split(',').map((s) => s.trim()).filter(Boolean),
      subject,
      text,
      html,
    }),
  });
  if (!res.ok) throw new Error(`Resend respondió ${res.status}: ${await res.text()}`);
}

export async function notifyPaidOrder(orderId: string) {
  const [o] = await query<OrderRow>(
    `SELECT id, name, email, phone, dni, address, city, province, postal_code, notes, shipping_cost, total FROM orders WHERE id = $1`,
    [orderId]
  );
  if (!o) return;
  const items = await query<ItemRow>(
    'SELECT product_name, variant_label, sku, quantity, unit_price FROM order_items WHERE order_id = $1 ORDER BY id',
    [orderId]
  );

  const code = o.id.slice(0, 8).toUpperCase();
  const siteUrl = (process.env.SITE_URL || '').replace(/\/$/, '');
  const adminUrl = siteUrl ? `${siteUrl}/admin/pedidos` : '';
  const firstName = o.name.split(' ')[0];
  const wa = waNumber(o.phone);
  const waUrl = wa
    ? `https://wa.me/${wa}?text=${encodeURIComponent(`Hola ${firstName}! Te escribo de MaxiSells por tu pedido #${code}. Coordinemos el envío.`)}`
    : '';

  const itemLines = items.map(
    (i) => `• ${i.quantity} × ${i.product_name}${i.variant_label ? ` (${i.variant_label})` : ''}${i.sku ? ` [${i.sku}]` : ''} — ${formatARS(i.unit_price * i.quantity)}`
  );
  const address = `${o.address}, ${o.city}, ${o.province} (CP ${o.postal_code})`;
  const shipping = o.shipping_cost === null ? 'a coordinar por WhatsApp' : formatARS(o.shipping_cost);

  const text = [
    `🛒 Venta nueva — Pedido #${code}`,
    `Total pagado: ${formatARS(o.total)} (envío: ${shipping})`,
    '',
    ...itemLines,
    '',
    `Cliente: ${o.name}${o.dni ? ` · DNI ${o.dni}` : ''}`,
    `Teléfono: ${o.phone}`,
    `Email: ${o.email}`,
    `Dirección: ${address}`,
    ...(o.notes ? [`Notas: ${o.notes}`] : []),
    '',
    ...(waUrl ? [`Escribirle por WhatsApp: ${waUrl}`] : []),
    ...(adminUrl ? [`Ver pedidos: ${adminUrl}`] : []),
  ].join('\n');

  const e = escapeHtml;
  const html = `
<div style="font-family:Arial,sans-serif;font-size:15px;color:#16203a">
  <h2 style="margin:0 0 8px">Venta nueva — Pedido #${e(code)}</h2>
  <p style="margin:0 0 12px"><strong>Total pagado: ${e(formatARS(o.total))}</strong> (envío: ${e(shipping)})</p>
  <ul style="padding-left:18px">${items
    .map((i) => `<li>${i.quantity} × ${e(i.product_name)}${i.variant_label ? ` (${e(i.variant_label)})` : ''}${i.sku ? ` <small>[${e(i.sku)}]</small>` : ''} — ${e(formatARS(i.unit_price * i.quantity))}</li>`)
    .join('')}</ul>
  <p style="margin:12px 0 4px"><strong>${e(o.name)}</strong>${o.dni ? ` · DNI ${e(o.dni)}` : ''}</p>
  <p style="margin:0 0 4px">Teléfono: ${e(o.phone)} · Email: ${e(o.email)}</p>
  <p style="margin:0 0 4px">Dirección: ${e(address)}</p>
  ${o.notes ? `<p style="margin:0 0 4px">Notas: ${e(o.notes)}</p>` : ''}
  <p style="margin:16px 0 0">
    ${waUrl ? `<a href="${e(waUrl)}" style="display:inline-block;background:#25d366;color:#0b141a;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:bold">Escribirle por WhatsApp</a>` : ''}
    ${adminUrl ? ` <a href="${e(adminUrl)}" style="margin-left:8px">Ver pedidos</a>` : ''}
  </p>
</div>`;

  const results = await Promise.allSettled([
    sendTelegram(text),
    sendEmail(`Venta nueva #${code} — ${formatARS(o.total)}`, text, html),
  ]);
  for (const r of results) if (r.status === 'rejected') console.error('aviso de venta', r.reason);
}
