import { useEffect, useState } from 'react';
import '../styles/landing.css';
import { CONTENT, type Lang } from './content';
import { Community } from './Community';
import { Faq } from './Faq';
import { FinalCta, Footer } from './Footer';
import { Hero } from './Hero';
import { HowItWorks, Strip } from './HowItWorks';
import { initialLanguage, saveLanguage } from './language';
import { Metrics } from './Metrics';
import { Nav } from './Nav';

/** Public landing at "/": bilingual (ES/EN); the app under /app stays in Spanish. */
export function LandingPage() {
  const [lang, setLang] = useState<Lang>(initialLanguage);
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
      <Nav t={t} lang={lang} setLang={setLang} />
      <main>
        <Hero t={t} />
        <Strip t={t} />
        <HowItWorks t={t} />
        <Metrics t={t} />
        <Community t={t} lang={lang} />
        <Faq t={t} />
        <FinalCta t={t} />
      </main>
      <Footer t={t} />
    </div>
  );
}
