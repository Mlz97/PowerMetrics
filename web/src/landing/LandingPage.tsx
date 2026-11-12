import { useEffect, useState } from 'react';
import { Outlet, useLocation, useOutletContext } from 'react-router-dom';
import '../styles/landing.css';
import { paths } from '../routes';
import { CONTENT, type Lang } from './content';
import type { Copy } from './copy';
import { Community } from './Community';
import { Faq } from './Faq';
import { FinalCta, Footer } from './Footer';
import { Hero } from './Hero';
import { HowItWorks, Strip } from './HowItWorks';
import { initialLanguage, saveLanguage } from './language';
import { Metrics } from './Metrics';
import { Nav } from './Nav';

type LandingContext = { t: Copy; lang: Lang };

export const useLandingCopy = () => useOutletContext<LandingContext>();

/** On page change: back to the top, or to the anchor when the URL has #section. */
function ScrollManager() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      requestAnimationFrame(() => document.getElementById(hash.slice(1))?.scrollIntoView());
    } else {
      window.scrollTo(0, 0);
    }
  }, [pathname, hash]);
  return null;
}

/** Public pages ("/" and "/analizar"): bilingual (ES/EN), with their own nav and footer. */
export function LandingLayout() {
  const [lang, setLang] = useState<Lang>(initialLanguage);
  const { pathname } = useLocation();
  const t = CONTENT[lang];

  useEffect(() => {
    const previous = document.documentElement.lang;
    document.documentElement.lang = lang;
    saveLanguage(lang);
    return () => {
      document.documentElement.lang = previous;
    };
  }, [lang]);

  return (
    <div className="lp-root">
      <ScrollManager />
      <Nav t={t} lang={lang} setLang={setLang} minimal={pathname !== paths.landing} />
      <Outlet context={{ t, lang } satisfies LandingContext} />
      <Footer t={t} />
    </div>
  );
}

export function LandingPage() {
  const { t, lang } = useLandingCopy();
  return (
    <main>
      <Hero t={t} />
      <Strip t={t} />
      <HowItWorks t={t} />
      <Metrics t={t} />
      <Community t={t} lang={lang} />
      <Faq t={t} />
      <FinalCta t={t} />
    </main>
  );
}
