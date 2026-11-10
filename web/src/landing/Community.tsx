import { useState } from 'react';
import { BOARD, ME, METRICS, MY_RANK, type Lang, type Lift, type MetricId } from './content';
import type { Copy } from './copy';
import { Eyebrow, SectionTitle, Segmented } from './ui';

export function Community({ t, lang }: { t: Copy; lang: Lang }) {
  const [lift, setLift] = useState<Lift>('squat');
  const [metricId, setMetricId] = useState<MetricId>('kg');

  const metrics = METRICS[lift];
  const metric = metrics.find((x) => x.id === metricId) ?? metrics[0];
  const rows = [...BOARD].sort((a, b) => b[metric.id] - a[metric.id]);

  const changeLift = (id: Lift) => {
    setLift(id);
    setMetricId(METRICS[id][0].id);
  };

  return (
    <section id="community" className="lp-section">
      <div className="lp-container">
        <Eyebrow>{t.community.tag}</Eyebrow>
        <SectionTitle className="lp-community__title">{t.community.title}</SectionTitle>
        <p className="lp-community__body">{t.community.body}</p>

        <div className="lp-board">
          <div className="lp-board__filters">
            <Segmented
              label={t.meta.liftLabel}
              value={lift}
              onChange={changeLift}
              options={[
                { value: 'squat', label: t.lifts.squat },
                { value: 'jump', label: t.lifts.jump },
              ]}
              className="lp-seg--flat"
            />
            <div role="group" aria-label={t.meta.metricLabel} className="lp-chips">
              {metrics.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  aria-pressed={x.id === metric.id}
                  onClick={() => setMetricId(x.id)}
                  className={`lp-chip ${x.id === metric.id ? 'is-on' : ''}`}
                >
                  {x[lang]}
                </button>
              ))}
            </div>
          </div>

          <span className="lp-board__context">{t.community.context[lift]}</span>

          <ol className="lp-board__rows">
            {rows.map((r, i) => (
              <li key={r.name} className="lp-row">
                <span className={`lp-row__rank ${i < 3 ? 'is-podium' : ''}`}>{i + 1}</span>
                <div className="lp-row__who">
                  <span aria-hidden="true" className="lp-row__avatar">
                    {r.name
                      .split(' ')
                      .map((w) => w[0])
                      .join('')}
                  </span>
                  <div className="lp-row__names">
                    <span className="lp-row__name">{r.name}</span>
                    <span className="lp-row__sub">{metric.sub(r)}</span>
                  </div>
                </div>
                <span className="lp-row__main">{metric.main(r)}</span>
              </li>
            ))}
          </ol>

          <div className="lp-row lp-row--me">
            <span className="lp-row__rank">#{MY_RANK[metric.id]}</span>
            <div className="lp-row__names">
              <span className="lp-row__name">{t.community.you}</span>
              <span className="lp-row__sub">{metric.sub(ME)}</span>
            </div>
            <span className="lp-row__main">{metric.main(ME)}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
