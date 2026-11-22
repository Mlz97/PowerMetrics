import { useState } from 'react';
import { JUMPS, SQUAT_REPS, type Lift } from './content';
import type { Copy } from './copy';
import { BarChart, Eyebrow, SectionTitle, Segmented, toBars } from './ui';

export function Metrics({ t }: { t: Copy }) {
  const [lift, setLift] = useState<Lift>('squat');
  const isSquat = lift === 'squat';
  const m = t.metrics[lift];
  const bars = toBars(isSquat ? SQUAT_REPS : JUMPS, { isSquat });

  return (
    <section id="metrics" className="lp-section">
      <div className="lp-container">
        <div className="lp-metrics__head">
          <div>
            <Eyebrow>{t.metrics.tag}</Eyebrow>
            <SectionTitle className="lp-metrics__title">{t.metrics.title}</SectionTitle>
          </div>
          <Segmented
            size="lg"
            label={t.meta.liftLabel}
            value={lift}
            onChange={setLift}
            options={[
              { value: 'squat', label: t.lifts.squat },
              { value: 'jump', label: t.lifts.jump },
            ]}
          />
        </div>

        <div className="lp-metrics__grid">
          <div className="lp-metrics__stats">
            {m.stats.map((s) => (
              <div key={s.k} className="lp-stat">
                <span className="lp-stat__k">{s.k}</span>
                <span className={`lp-stat__v ${'accent' in s && s.accent ? 'is-accent' : ''}`}>{s.v}</span>
                <span className="lp-stat__d">{s.d}</span>
              </div>
            ))}
          </div>

          <div className="lp-chart">
            <div className="lp-chart__head">
              <span className="lp-chart__title">{m.chartTitle}</span>
              <span className="lp-chart__sub">{m.chartSub}</span>
            </div>
            <div className="lp-chart__plot">
              <BarChart bars={bars} />
            </div>
            <div aria-hidden="true" className="lp-chart__axis">
              {bars.map((_, i) => (
                <span key={i}>
                  {isSquat ? 'R' : 'J'}
                  {i + 1}
                </span>
              ))}
            </div>
            <p className="lp-chart__note">{m.note}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
