import { Link } from 'react-router-dom';
import { paths } from '../routes';
import type { Copy } from './copy';
import { Logo } from './ui';

export function FinalCta({ t }: { t: Copy }) {
  const c = t.finalCta;
  return (
    <section id="start" className="lp-section lp-section--final">
      <div className="lp-container">
        <div className="lp-final">
          <div aria-hidden="true" className="lp-final__stripes" />
          <div className="lp-final__copy">
            <span className="lp-final__tag">{c.tag}</span>
            <h2 className="lp-final__title">{c.title}</h2>
            <p className="lp-final__body">{c.body}</p>
          </div>
          <Link to={paths.landingAnalyze} className="lp-btn lp-btn--dark">
            {c.button} <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </section>
  );
}

export function Footer({ t }: { t: Copy }) {
  const links: [string, string][] = [
    ['#faq', t.footer.privacy],
    ['#faq', t.footer.terms],
    ['#faq', t.footer.contact],
    ['https://github.com', 'GitHub'], // TODO: repository URL
  ];
  return (
    <footer className="lp-footer">
      <div className="lp-container lp-footer__inner">
        <div className="lp-footer__brand">
          <Logo small />
          <span className="lp-footer__year">© {new Date().getFullYear()}</span>
        </div>
        <nav aria-label="Footer" className="lp-footer__links">
          {links.map(([href, label]) => (
            <a key={label} href={href}>
              {label}
            </a>
          ))}
        </nav>
      </div>
    </footer>
  );
}
