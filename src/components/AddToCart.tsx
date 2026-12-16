'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useCart, MAX_QTY } from './CartProvider';
import { formatARS, formatUSD, usdFromArs } from '@/lib/format';
import type { Variant } from '@/lib/catalog';

export default function AddToCart({
  slug, name, image, optionNames, variants, cotizacion,
}: {
  slug: string; name: string; image: string | null; optionNames: string[]; variants: Variant[]; cotizacion: number | null;
}) {
  const { add } = useCart();
  const firstAvailable = variants.find((v) => v.available) ?? variants[0];
  const [variantId, setVariantId] = useState(firstAvailable.id);
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const v = variants.find((x) => x.id === variantId) ?? firstAvailable;
  const usd = usdFromArs(v.price, cotizacion);
  const label = v.options.join(' / ');

  return (
    <div className="buy-box">
      <div className="price price-big">
        {v.compare_at && v.compare_at > v.price ? <span className="price-old">{formatARS(v.compare_at)}</span> : null}
        <span className="price-now">{formatARS(v.price)}</span>
        {usd !== null && <span className="price-usd">≈ {formatUSD(usd)}</span>}
      </div>

      {variants.length > 1 && (
        <label className="field">
          <span>{optionNames.join(' / ') || 'Opción'}</span>
          <select value={variantId} onChange={(e) => { setVariantId(Number(e.target.value)); setAdded(false); }}>
            {variants.map((x) => (
              <option key={x.id} value={x.id}>
                {x.options.join(' / ') || `Opción ${variants.indexOf(x) + 1}`}{x.available ? '' : ' (sin stock)'}
              </option>
            ))}
          </select>
        </label>
      )}

      {v.available ? (
        <>
          <label className="field field-qty">
            <span>Cantidad</span>
            <input type="number" min={1} max={MAX_QTY} value={qty} onChange={(e) => setQty(Math.max(1, Math.min(MAX_QTY, Number(e.target.value) || 1)))} />
          </label>
          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={() => {
              add({ variantId: v.id, slug, name, label, image: v.image ?? image, price: v.price }, qty);
              setAdded(true);
            }}
          >
            Agregar al carrito
          </button>
          {added && (
            <p className="added">
              Agregado. <Link href="/carrito">Ver carrito</Link>
            </p>
          )}
        </>
      ) : (
        <p className="out-msg">Sin stock por el momento.</p>
      )}
    </div>
  );
}
