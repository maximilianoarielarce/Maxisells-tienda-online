import { GARANTIA, SITE, whatsappLink } from '@/lib/site';

export default function Footer() {
  return (
    <footer className="site-footer" id="contacto">
      <div className="container footer-grid">
        <div>
          <strong>MaxiSells</strong>
          <p>{GARANTIA.resumen}</p>
          <p>Envíos a todo el país.</p>
        </div>
        <div>
          <strong>Contacto</strong>
          <p><a href={whatsappLink('Hola! Tengo una consulta')} target="_blank" rel="noopener">WhatsApp {SITE.whatsappLabel}</a></p>
          <p><a href={`mailto:${SITE.email}`}>{SITE.email}</a></p>
          <p><a href={SITE.instagram} target="_blank" rel="noopener">Instagram @maxisells</a></p>
        </div>
      </div>
      <div className="container copyright">© {new Date().getFullYear()} MaxiSells</div>
    </footer>
  );
}
