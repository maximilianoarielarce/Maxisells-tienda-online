'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { checkPassword, endSession, requireAdmin, startSession } from '@/lib/auth';
import { setSetting } from '@/lib/settings';
import { query } from '@/lib/db';

export async function login(_: string | null, form: FormData) {
  if (!checkPassword(String(form.get('password') ?? ''))) return 'Clave incorrecta';
  await startSession();
  redirect('/admin');
}

export async function logout() {
  await endSession();
  redirect('/admin/login');
}

export async function saveCotizacion(form: FormData) {
  await requireAdmin();
  const raw = String(form.get('cotizacion') ?? '').replace(/\./g, '').replace(',', '.').trim();
  const value = Number(raw);
  await setSetting('cotizacion_usd', raw === '' || !Number.isFinite(value) || value <= 0 ? '' : String(value));
  revalidatePath('/', 'layout');
}

export async function saveZones(form: FormData) {
  await requireAdmin();
  const ids = form.getAll('id').map(Number);
  for (const id of ids) {
    const raw = String(form.get(`cost_${id}`) ?? '').replace(/\./g, '').trim();
    const cost = raw === '' ? null : Math.max(0, Math.round(Number(raw)));
    await query('UPDATE shipping_zones SET cost = $1 WHERE id = $2', [Number.isFinite(cost) ? cost : null, id]);
  }
  revalidatePath('/', 'layout');
}

export async function setOrderStatus(form: FormData) {
  await requireAdmin();
  const id = String(form.get('id'));
  const status = String(form.get('status'));
  if (!['pendiente', 'pagado', 'enviado', 'entregado', 'cancelado', 'rechazado', 'devuelto'].includes(status)) return;
  await query('UPDATE orders SET status = $1 WHERE id = $2', [status, id]);
  revalidatePath('/admin/pedidos');
}

export async function setImageChoice(form: FormData) {
  await requireAdmin();
  const hash = String(form.get('hash'));
  const choice = String(form.get('choice'));
  if (choice === 'ok') {
    await query('UPDATE images SET reviewed = TRUE WHERE hash = $1', [hash]);
  } else if (choice === 'original' || choice === 'oculta') {
    await query('UPDATE images SET choice = $2, reviewed = TRUE WHERE hash = $1', [hash, choice]);
  } else if (choice === 'automatica') {
    await query('UPDATE images SET choice = NULL, reviewed = TRUE WHERE hash = $1', [hash]);
  }
  revalidatePath('/', 'layout');
}
