import { Link } from 'react-router-dom';
import { paths } from '../routes';
import { SQUAT_REPS } from './content';
import type { Copy } from './copy';
import { BarChart, Eyebrow, toBars } from './ui';

export function Hero({ t }: { t: Copy }) {
  const h = t.hero;
  const bars = toBars(SQUAT_REPS, { isSquat: true, maxPct: 78 });

  return (
    <section id="top" className="lp-hero">
      <div className="lp-container lp-hero__grid">
        <div className="lp-hero__copy">
          <Eyebrow className="lp-hero__tag">{h.tag}</Eyebrow>
          <h1 className="lp-hero__title">{h.title}</h1>
          <p className="lp-hero__body">{h.body}</p>
          <div className="lp-hero__ctas">
            <Link to={paths.landingAnalyze} className="lp-btn lp-btn--primary">
              {h.cta} <span aria-hidden="true">→</span>
            </Link>
            <a href="#metrics" className="lp-btn lp-btn--ghost">
              {h.cta2}
            </a>
          </div>
          <span className="lp-hero__note">{h.note}</span>
        </div>

        {/* Result mock */}
        <div className="lp-mock">
          <div className="lp-mock__video">
            <picture>
              <source srcSet="/images/hero-squat.webp" type="image/webp" />
              <img
                src="/images/hero-squat.png"
                alt={h.mockImageAlt}
                width={496}
                height={332}
                decoding="async"
                className="lp-mock__img"
              />
            </picture>
            <span className="lp-mock__ai">{h.mockAiNote}</span>
            <div className="lp-mock__chip">
              <span className="lp-mock__chip-label">{h.mockChip}</span>
              <span className="lp-mock__chip-value">0.62 m/s</span>
            </div>
            <div className="lp-mock__status">● {h.mockStatus}</div>
          </div>
          <div className="lp-mock__head">
            <span className="lp-mock__title">{h.mockTitle}</span>
            <span className="lp-mock__load">140 kg</span>
          </div>
          <div className="lp-mock__chart">
            <BarChart bars={bars} compact />
          </div>
          <div className="lp-mock__stats">
            {h.stats.map((s) => (
              <div key={s.k} className="lp-mock__stat">
                <span className="lp-mock__stat-k">{s.k}</span>
                <span className="lp-mock__stat-v">{s.v}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
