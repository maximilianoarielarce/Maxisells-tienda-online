import { NextResponse } from 'next/server';
import { syncPayment } from '@/lib/orders';

// Mercado Pago avisa acá cada cambio de un pago. Se vuelve a consultar el pago
// en la API de Mercado Pago antes de actualizar el pedido.
export async function POST(req: Request) {
  const url = new URL(req.url);
  let type = url.searchParams.get('type') ?? url.searchParams.get('topic');
  let id = url.searchParams.get('data.id') ?? url.searchParams.get('id');
  try {
    const body = await req.json();
    type = body.type ?? body.topic ?? type;
    id = body.data?.id ?? id;
  } catch {}
  if (type === 'payment' && id) {
    try {
      await syncPayment(String(id));
    } catch (e) {
      console.error('webhook', e);
      return NextResponse.json({ ok: false }, { status: 500 });
    }
  }
  return NextResponse.json({ ok: true });
}
