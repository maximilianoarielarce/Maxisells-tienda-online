import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { zoneForProvince } from '@/lib/settings';
import { createPreference } from '@/lib/mercadopago';
import { PROVINCIAS } from '@/lib/site';

type Body = {
  customer?: Record<string, string>;
  items?: { variantId: number; quantity: number }[];
};

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export async function POST(req: Request) {
  let body: Body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Pedido inválido' }, { status: 400 });
  }

  const c = body.customer ?? {};
  const customer = {
    name: clean(c.name, 100),
    email: clean(c.email, 120),
    phone: clean(c.phone, 40),
    dni: clean(c.dni, 15),
    address: clean(c.address, 150),
    city: clean(c.city, 80),
    province: clean(c.province, 60),
    postal_code: clean(c.postal_code, 10),
    notes: clean(c.notes, 500),
  };
  if (!customer.name || !customer.phone || !customer.address || !customer.city || !customer.postal_code) {
    return NextResponse.json({ error: 'Completá todos los datos obligatorios' }, { status: 400 });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email)) {
    return NextResponse.json({ error: 'Revisá el email' }, { status: 400 });
  }
  if (!PROVINCIAS.includes(customer.province)) {
    return NextResponse.json({ error: 'Elegí una provincia' }, { status: 400 });
  }

  const wanted = new Map<number, number>();
  for (const it of body.items ?? []) {
    const id = Number(it.variantId);
    const qty = Math.floor(Number(it.quantity));
    if (!Number.isInteger(id) || qty < 1 || qty > 20) continue;
    wanted.set(id, Math.min(20, (wanted.get(id) ?? 0) + qty));
  }
  if (wanted.size === 0 || wanted.size > 50) {
    return NextResponse.json({ error: 'El carrito está vacío' }, { status: 400 });
  }

  const { rows: variants } = await pool.query<{
    id: number; sku: string | null; options: string[]; price: number; available: boolean; slug: string; name: string; image: string | null; active: boolean;
  }>(
    `SELECT v.id, v.sku, v.options, v.price, v.available, p.slug, p.name, COALESCE((visible_images(ARRAY[v.image]))[1], (visible_images(p.images))[1]) AS image, p.active
     FROM variants v JOIN products p ON p.id = v.product_id WHERE v.id = ANY($1::int[])`,
    [[...wanted.keys()]]
  );
  const unavailable = variants.filter((v) => !v.available || !v.active).map((v) => v.name);
  if (variants.length !== wanted.size || unavailable.length > 0) {
    return NextResponse.json(
      { error: unavailable.length ? `Sin stock: ${unavailable.join(', ')}. Quitalo del carrito para continuar.` : 'Algún producto del carrito ya no está disponible' },
      { status: 409 }
    );
  }

  const zone = await zoneForProvince(customer.province);
  const shippingCost = zone?.cost ?? null;
  const subtotal = variants.reduce((n, v) => n + v.price * wanted.get(v.id)!, 0);
  const total = subtotal + (shippingCost ?? 0);
  const orderId = crypto.randomUUID();

  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query(
      `INSERT INTO orders (id, name, email, phone, dni, address, city, province, postal_code, notes, zone_name, shipping_cost, subtotal, total)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
      [orderId, customer.name, customer.email, customer.phone, customer.dni || null, customer.address, customer.city, customer.province,
        customer.postal_code, customer.notes || null, zone?.name ?? null, shippingCost, subtotal, total]
    );
    for (const v of variants) {
      await db.query(
        `INSERT INTO order_items (order_id, variant_id, product_slug, product_name, variant_label, sku, unit_price, quantity)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [orderId, v.id, v.slug, v.name, v.options.join(' / ') || null, v.sku, v.price, wanted.get(v.id)]
      );
    }
    await db.query('COMMIT');
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  } finally {
    db.release();
  }

  const baseUrl = (process.env.SITE_URL || new URL(req.url).origin).replace(/\/$/, '');
  try {
    const items = variants.map((v) => ({
      id: String(v.id),
      title: v.options.length ? `${v.name} (${v.options.join(' / ')})` : v.name,
      quantity: wanted.get(v.id)!,
      unit_price: v.price,
      picture_url: v.image ? `${baseUrl}${v.image}` : undefined,
    }));
    if (shippingCost && shippingCost > 0) {
      items.push({ id: 'envio', title: `Envío (${zone!.name})`, quantity: 1, unit_price: shippingCost, picture_url: undefined });
    }
    const pref = await createPreference({ orderId, items, payer: { name: customer.name, email: customer.email }, baseUrl });
    await pool.query('UPDATE orders SET mp_preference_id = $1 WHERE id = $2', [pref.id, orderId]);
    return NextResponse.json({ url: pref.init_point, orderId });
  } catch (e) {
    console.error(e);
    await pool.query("UPDATE orders SET status = 'error' WHERE id = $1", [orderId]);
    return NextResponse.json({ error: 'No pudimos conectar con Mercado Pago. Probá de nuevo o escribinos por WhatsApp.' }, { status: 502 });
  }
}
