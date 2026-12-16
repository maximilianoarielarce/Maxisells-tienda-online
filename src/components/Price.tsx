import { formatARS, formatUSD, usdFromArs } from '@/lib/format';

export default function Price({ price, compareAt, cotizacion, big }: { price: number; compareAt?: number | null; cotizacion: number | null; big?: boolean }) {
  const usd = usdFromArs(price, cotizacion);
  const showCompare = compareAt && compareAt > price;
  return (
    <div className={big ? 'price price-big' : 'price'}>
      {showCompare ? <span className="price-old">{formatARS(compareAt)}</span> : null}
      <span className="price-now">{formatARS(price)}</span>
      {usd !== null && <span className="price-usd">≈ {formatUSD(usd)}</span>}
    </div>
  );
}
