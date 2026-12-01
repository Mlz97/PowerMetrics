import { useEffect } from 'react';
import { MIN_RECOMMENDED_FPS } from '../../domain/jumpMath';
import type { BarTone, ResultSummary } from '../../domain/resultSummary';
import { BarChart, Button } from '../atoms';

const TONE_COLORS: Record<BarTone, string> = {
  top: 'var(--pm-accent)',
  normal: 'var(--pm-accent-mid)',
  low: 'var(--pm-accent-soft)',
  invalid: 'var(--pm-handle)',
};

/** Bottom sheet with the metrics of a finished analysis; the video itself is deleted when the analysis ends. */
export function ResultSheet({
  summary,
  lowFps,
  fps,
  onDone,
  onOpenHistory,
}: {
  summary: ResultSummary;
  lowFps: boolean;
  fps: number | null;
  onDone: () => void;
  onOpenHistory: () => void;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onDone();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDone]);

  return (
    <div className="scrim" onClick={onDone}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="result-title" onClick={(e) => e.stopPropagation()}>
        <span className="sheet-handle" />
        <div className="stack" style={{ gap: 4 }}>
          <h2 id="result-title" className="display" style={{ fontSize: 22 }}>
            {summary.title}
          </h2>
          <span className="secondary" style={{ fontSize: 14 }}>
            {summary.note}
          </span>
          {lowFps && (
            <span className="accent-light" style={{ fontSize: 13 }}>
              Filmed at {fps != null ? Math.round(fps) : '?'} fps: record at {MIN_RECOMMENDED_FPS} fps or more for an accurate height.
            </span>
          )}
        </div>
        {summary.bars.length > 0 && (
          <div style={{ paddingTop: 16 }}>
            <BarChart bars={summary.bars.map((b) => ({ fraction: b.fraction, color: TONE_COLORS[b.tone], label: b.label }))} />
          </div>
        )}
        <div className="row" style={{ gap: 8, alignItems: 'stretch' }}>
          {summary.stats.map((stat) => (
            <div key={stat.label} className="stat-tile grow" style={{ padding: 12 }}>
              <span className="stat-label" style={{ fontSize: 11 }}>
                {stat.label}
              </span>
              <span className="mono" style={{ fontSize: 16 }}>
                {stat.value}
              </span>
            </div>
          ))}
        </div>
        <div className="row" style={{ gap: 10 }}>
          <Button variant="outline" small onClick={onDone} style={{ flex: 1 }}>
            Done
          </Button>
          <Button small onClick={onOpenHistory} style={{ flex: 2 }}>
            See in Historic
          </Button>
        </div>
      </div>
    </div>
  );
}
