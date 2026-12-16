import Link from 'next/link';
import CartLink from './CartLink';
import { getCategoryTree } from '@/lib/catalog';
import { buildMenu } from '@/lib/menu';
import { isChristmas } from '@/lib/season';
import Guirnalda from './Guirnalda';

export default async function Header() {
  const { groups, featured } = buildMenu(await getCategoryTree());
  const navidad = isChristmas();

  return (
    <header className="site-header">
      <div className="container header-row">
        <Link href="/" className="brand" aria-label="MaxiSells, inicio">
          <span className="logo-wrap">
            <img src="/logo.svg" alt="" width={40} height={40} />
            {navidad && <img src="/navidad/gorro.svg" alt="" className="gorro" width={30} height={26} />}
          </span>
          <span className="brand-name">MaxiSells</span>
        </Link>
        <form action="/productos" className="search">
          <input type="search" name="q" placeholder="¿Qué estás buscando?" aria-label="Buscar productos" />
          <button type="submit">Buscar</button>
        </form>
        <CartLink />
      </div>

      {/* Menú de computadora: pocos botones, cada uno abre un panel con sus categorías */}
      <nav className="main-nav" aria-label="Menú principal">
        <ul className="container main-nav-list">
          <li><Link href="/">Inicio</Link></li>
          <li><Link href="/productos?ofertas=1">Ofertas</Link></li>
          {groups.map((g) => (
            <li key={g.label} className="has-mega">
              <Link href={`/productos?categoria=${g.cats[0].slug}`} className="mega-trigger">{g.label}</Link>
              <div className="mega">
                <div className="container mega-grid">
                  {g.cats.map((c) => (
                    <div key={c.id} className="mega-col">
                      <Link href={`/productos?categoria=${c.slug}`} className="mega-title">{c.name}</Link>
                      {c.children.map((s) => (
                        <Link key={s.id} href={`/productos?categoria=${s.slug}`}>{s.name}</Link>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </li>
          ))}
          {featured && (
            <li className="has-mega">
              <Link href={`/productos?categoria=${featured.slug}`} className="mega-trigger featured">✦ {featured.name}</Link>
              {featured.children.length > 0 && (
                <div className="mega mega-small">
                  <div className="mega-list">
                    {featured.children.map((s) => (
                      <Link key={s.id} href={`/productos?categoria=${s.slug}`}>{s.name}</Link>
                    ))}
                  </div>
                </div>
              )}
            </li>
          )}
          <li><a href="#contacto">Contacto</a></li>
        </ul>
      </nav>

      {/* Menú de celular: un botón que despliega todas las categorías */}
      <details className="mobile-nav container">
        <summary>☰ Categorías</summary>
        <div className="mobile-nav-body">
          <Link href="/productos?ofertas=1" className="mobile-link">Ofertas</Link>
          {featured && (
            <Link href={`/productos?categoria=${featured.slug}`} className="mobile-link featured">✦ {featured.name}</Link>
          )}
          {groups.map((g) => (
            <div key={g.label} className="mobile-group">
              <span className="mobile-group-title">{g.label}</span>
              {g.cats.map((c) => (
                <details key={c.id}>
                  <summary>{c.name}</summary>
                  <Link href={`/productos?categoria=${c.slug}`}>Ver todo</Link>
                  {c.children.map((s) => (
                    <Link key={s.id} href={`/productos?categoria=${s.slug}`}>{s.name}</Link>
                  ))}
                </details>
              ))}
            </div>
          ))}
          <a href="#contacto" className="mobile-link">Contacto</a>
        </div>
      </details>

      {navidad && <Guirnalda />}
    </header>
  );
}
