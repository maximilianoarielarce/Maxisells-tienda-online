import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { getSetting, getZones } from '@/lib/settings';
import { query } from '@/lib/db';
import { logout, saveCotizacion, saveZones, setImageChoice } from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Admin' };

export default async function Admin() {
  await requireAdmin();
  const [cotizacion, zones, stats, syncs, photos] = await Promise.all([
    getSetting('cotizacion_usd'),
    getZones(),
    query<{ products: number; available: number; orders: number; paid: number }>(`
      SELECT (SELECT COUNT(*)::int FROM products WHERE active) AS products,
        (SELECT COUNT(DISTINCT v.product_id)::int FROM variants v JOIN products p ON p.id = v.product_id WHERE v.available AND p.active) AS available,
        (SELECT COUNT(*)::int FROM orders) AS orders,
        (SELECT COUNT(*)::int FROM orders WHERE status IN ('pagado','enviado','entregado')) AS paid`),
    query<{ id: number; mode: string; started_at: Date; ok: boolean | null; summary: string | null }>(
      'SELECT id, mode, started_at, ok, summary FROM sync_log ORDER BY id DESC LIMIT 8'
    ),
    query<{ hash: string; path: string; status: string; choice: string | null; info: { motivo?: string; nombre?: boolean; precios?: [string, string][] } | null; product: string | null; slug: string | null }>(`
      SELECT i.hash, i.path, i.status, i.choice, i.edit_info AS info, p.name AS product, p.slug
      FROM images i JOIN LATERAL (SELECT name, slug FROM products WHERE i.path = ANY(images) AND active LIMIT 1) p ON TRUE
      WHERE NOT i.reviewed AND (i.status = 'fallo' OR i.status = 'editada')
      ORDER BY i.status, i.updated_at DESC NULLS LAST LIMIT 60`),
  ]);
  const s = stats[0];

  return (
    <div className="container section admin">
      <div className="catalog-head">
        <h1>Panel de administración</h1>
        <form action={logout}><button className="btn btn-small">Salir</button></form>
      </div>

      <div className="stats">
        <div><strong>{s.products}</strong><span>productos</span></div>
        <div><strong>{s.available}</strong><span>con stock</span></div>
        <div><strong>{s.orders}</strong><span>pedidos</span></div>
        <div><strong>{s.paid}</strong><span>pagados</span></div>
      </div>
      <p><Link href="/admin/pedidos" className="btn btn-primary">Ver pedidos</Link></p>

      <section className="form-card">
        <h2>Sincronización con el proveedor</h2>
        <p className="muted">Rápida cada hora y completa a las 4 h y 14 h (GitHub Actions).</p>
        {syncs.length === 0 ? (
          <p className="muted">Todavía no corrió ninguna sincronización.</p>
        ) : (
          <table className="table">
            <thead><tr><th>Fecha</th><th>Tipo</th><th>Estado</th><th>Resultado</th></tr></thead>
            <tbody>
              {syncs.map((s) => (
                <tr key={s.id}>
                  <td>{new Date(s.started_at).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', hourCycle: 'h23' })}</td>
                  <td>{s.mode}</td>
                  <td>
                    <span className={`status ${s.ok === false ? 'status-rechazado' : s.ok ? 'status-pagado' : ''}`}>
                      {s.ok === null ? 'en curso' : s.ok ? 'ok' : 'error'}
                    </span>
                  </td>
                  <td className="muted">{s.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {photos.length > 0 && (
        <section className="form-card">
          <h2>Fotos revisadas automáticamente ({photos.length})</h2>
          <p className="muted">
            Las fotos nuevas del proveedor se revisan solas: se borra su nombre y se ajustan los precios escritos.
            Las <strong>editadas</strong> ya se muestran en la tienda; miralas si querés. Las que <strong>no se pudieron editar</strong> están ocultas.
          </p>
          <div className="flagged-grid">
            {photos.map((f) => {
              const edited = f.path.replace(/\.(\w+)$/, '-e.$1');
              return (
                <div key={f.hash} className="flagged">
                  <div className="flagged-imgs">
                    <a href={f.path} target="_blank" rel="noopener"><img src={f.path} alt="Original" loading="lazy" /></a>
                    {f.status === 'editada' && <a href={edited} target="_blank" rel="noopener"><img src={edited} alt="Editada" loading="lazy" /></a>}
                  </div>
                  <div>
                    {f.slug ? <a href={`/producto/${f.slug}`} target="_blank" rel="noopener">{f.product}</a> : <span>{f.product}</span>}
                    {f.status === 'editada' ? (
                      <p className="muted">
                        <span className="status status-pagado">editada</span>{' '}
                        {f.info?.nombre ? 'Se borró el nombre del proveedor. ' : ''}
                        {f.info?.precios?.map(([a, b]) => `${a} → ${b}`).join(', ')}
                      </p>
                    ) : (
                      <p className="muted">
                        <span className="status status-rechazado">oculta</span> No se pudo editar: {f.info?.motivo}
                      </p>
                    )}
                    <form action={setImageChoice} className="inline-form">
                      <input type="hidden" name="hash" value={f.hash} />
                      {f.status === 'editada' && <button name="choice" value="ok" className="btn btn-small">Está bien</button>}
                      <button name="choice" value="original" className="btn btn-small">Mostrar la original</button>
                      {f.status === 'editada' && <button name="choice" value="oculta" className="btn btn-small">Ocultar</button>}
                      {f.status === 'fallo' && <button name="choice" value="oculta" className="btn btn-small">Dejar oculta</button>}
                    </form>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="form-card">
        <h2>Cotización del dólar</h2>
        <p className="muted">Los precios están en pesos. Si cargás una cotización, cada producto muestra también el valor aproximado en dólares. Dejalo vacío para mostrar solo pesos.</p>
        <form action={saveCotizacion} className="inline-form">
          <label className="field"><span>1 US$ = $</span><input name="cotizacion" defaultValue={cotizacion ?? ''} inputMode="decimal" placeholder="Ej: 1450" /></label>
          <button className="btn btn-primary">Guardar</button>
        </form>
      </section>

      <section className="form-card">
        <h2>Costos de envío por zona</h2>
        <p className="muted">Dejá el campo vacío para que el envío figure como &quot;a coordinar&quot;. Poné 0 para envío gratis.</p>
        <form action={saveZones}>
          <table className="table">
            <thead><tr><th>Zona</th><th>Provincias</th><th>Costo ($)</th></tr></thead>
            <tbody>
              {zones.map((z) => (
                <tr key={z.id}>
                  <td>{z.name}<input type="hidden" name="id" value={z.id} /></td>
                  <td className="muted">{z.provinces.join(', ')}</td>
                  <td><input name={`cost_${z.id}`} defaultValue={z.cost ?? ''} inputMode="numeric" className="cost-input" /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <button className="btn btn-primary">Guardar envíos</button>
        </form>
      </section>
    </div>
  );
}
