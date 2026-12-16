import { query } from '@/lib/db';

// Muestra las fotos de los productos con dirección propia (/img/<código>.webp).
// La foto se busca en el servidor del proveedor y queda guardada en la caché de Vercel.
const TYPES: Record<string, string> = { webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif' };

export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const m = file.match(/^([0-9a-f]{24})(-e)?\.(\w+)$/);
  if (!m) return new Response('No encontrada', { status: 404 });
  const [row] = await query<{ url: string; edited: Buffer | null }>(
    'SELECT url, CASE WHEN $2 THEN edited END AS edited FROM images WHERE hash = $1',
    [m[1], !!m[2]]
  );
  if (!row) return new Response('No encontrada', { status: 404 });
  // versión editada automáticamente (sin el nombre del proveedor y con precios propios)
  if (m[2]) {
    if (!row.edited) return new Response('No encontrada', { status: 404 });
    return new Response(new Uint8Array(row.edited), {
      headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=86400, s-maxage=604800' },
    });
  }

  const upstream = await fetch(row.url, { cache: 'no-store' }).catch(() => null);
  if (!upstream || !upstream.ok || !upstream.body) {
    return new Response('No encontrada', { status: 404, headers: { 'Cache-Control': 'public, s-maxage=600' } });
  }
  return new Response(upstream.body, {
    headers: {
      'Content-Type': upstream.headers.get('content-type') ?? TYPES[m[3].toLowerCase()] ?? 'image/webp',
      'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400',
    },
  });
}
