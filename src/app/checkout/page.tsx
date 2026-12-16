import type { Metadata } from 'next';
import CheckoutForm from './CheckoutForm';
import { getZones } from '@/lib/settings';
import { PROVINCIAS } from '@/lib/site';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Finalizar compra' };

export default async function Checkout() {
  const zones = await getZones();
  const costs: Record<string, number | null> = {};
  for (const prov of PROVINCIAS) costs[prov] = zones.find((z) => z.provinces.includes(prov))?.cost ?? null;
  return (
    <div className="container section">
      <h1>Finalizar compra</h1>
      <CheckoutForm provincias={PROVINCIAS} costs={costs} />
    </div>
  );
}
