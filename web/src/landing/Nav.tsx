import { Link } from 'react-router-dom';
import { paths } from '../routes';
import type { Copy } from './copy';
import type { Lang } from './content';
import { Logo, Segmented } from './ui';

export function Nav({
  t,
  lang,
  setLang,
  minimal = false,
}: {
  t: Copy;
  lang: Lang;
  setLang: (lang: Lang) => void;
  /** Outside the landing: only the logo and the language switch */
  minimal?: boolean;
}) {
  const links: [string, string][] = [
    ['#how', t.nav.how],
    ['#metrics', t.nav.metrics],
    ['#community', t.nav.community],
    ['#faq', t.nav.faq],
  ];
  return (
    <header className="lp-nav">
      <div className="lp-container lp-nav__inner">
        <Link to={paths.landing} className="lp-nav__home">
          <Logo />
        </Link>
        {!minimal && (
          <nav aria-label={t.meta.navLabel} className="lp-nav__links">
            {links.map(([href, label]) => (
              <a key={href} href={`/${href}`}>
                {label}
              </a>
            ))}
          </nav>
        )}
        <div className="lp-nav__actions">
          <Segmented
            size="sm"
            accentActive
            label={t.meta.langLabel}
            value={lang}
            onChange={setLang}
            options={[
              { value: 'es', label: 'ES' },
              { value: 'en', label: 'EN' },
            ]}
          />
          {!minimal && (
            <Link to={paths.landingAnalyze} className="lp-btn lp-btn--nav">
              {t.nav.cta}
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
