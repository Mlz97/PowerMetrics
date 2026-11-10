import type { Copy } from './copy';
import { Eyebrow, SectionTitle } from './ui';

export function Strip({ t }: { t: Copy }) {
  return (
    <section aria-label={t.strip.label} className="lp-strip">
      <div className="lp-container lp-strip__grid">
        {t.strip.items.map((x) => (
          <div key={x.k} className="lp-strip__item">
            <span className="lp-strip__v">{x.v}</span>
            <span className="lp-strip__k">{x.k}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

export function HowItWorks({ t }: { t: Copy }) {
  const h = t.how;
  return (
    <section id="how" className="lp-section lp-section--how">
      <div className="lp-container">
        <Eyebrow>{h.tag}</Eyebrow>
        <SectionTitle className="lp-how__title">{h.title}</SectionTitle>

        <ol className="lp-how__steps">
          {h.steps.map((st) => (
            <li key={st.n} className="lp-step">
              <div className="lp-step__head">
                <span className="lp-step__n">{st.n}</span>
                <span className="lp-step__chip">{st.chip}</span>
              </div>
              <div className="lp-spacer" />
              <h3 className="lp-step__title">{st.t}</h3>
              <p className="lp-step__body">{st.b}</p>
            </li>
          ))}
        </ol>

        <div className="lp-how__cards">
          {/* How we measure */}
          <div className="lp-card">
            <Eyebrow className="lp-eyebrow--sm">{h.measure.tag}</Eyebrow>
            <h3 className="lp-card__title">{h.measure.title}</h3>
            <p className="lp-card__body">{h.measure.body}</p>
            <div aria-hidden="true" className="lp-formula">
              <span className="lp-formula__term">178 cm</span>
              <span className="lp-formula__op">÷</span>
              <span className="lp-formula__term">712 px</span>
              <span className="lp-formula__op">=</span>
              <span className="lp-formula__term is-result">0.25 cm/px</span>
            </div>
          </div>

          {/* Why VBT */}
          <div className="lp-card">
            <Eyebrow className="lp-eyebrow--sm">{h.vbt.tag}</Eyebrow>
            <h3 className="lp-card__title">{h.vbt.title}</h3>
            <p className="lp-card__body">{h.vbt.body}</p>
            <ul className="lp-points">
              {h.vbt.points.map((p, i) => (
                <li key={i}>
                  <span className="lp-points__n">{String(i + 1).padStart(2, '0')}</span>
                  <span>{p}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
