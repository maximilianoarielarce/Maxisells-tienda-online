import { query } from './db';

export async function getSetting(key: string): Promise<string | null> {
  const rows = await query<{ value: string }>('SELECT value FROM settings WHERE key = $1', [key]);
  return rows[0]?.value ?? null;
}

export async function setSetting(key: string, value: string) {
  await query(
    'INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
    [key, value]
  );
}

export async function getCotizacion(): Promise<number | null> {
  const v = Number(await getSetting('cotizacion_usd'));
  return Number.isFinite(v) && v > 0 ? v : null;
}

export type Zone = { id: number; name: string; provinces: string[]; cost: number | null };

export async function getZones(): Promise<Zone[]> {
  return query<Zone>('SELECT id, name, provinces, cost FROM shipping_zones ORDER BY position, id');
}

export async function zoneForProvince(province: string): Promise<Zone | null> {
  const zones = await getZones();
  return zones.find((z) => z.provinces.includes(province)) ?? null;
}
