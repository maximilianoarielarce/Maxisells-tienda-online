const ars = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
const usd = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });

export const formatARS = (n: number) => `$ ${ars.format(n)}`;
export const formatUSD = (n: number) => `US$ ${usd.format(n)}`;

export function usdFromArs(n: number, cotizacion: number | null) {
  return cotizacion && cotizacion > 0 ? Math.round(n / cotizacion) : null;
}
