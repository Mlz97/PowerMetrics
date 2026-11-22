import type { ReactNode } from 'react';

export function Logo({ small = false }: { small?: boolean }) {
  return (
    <span className={`lp-logo ${small ? 'lp-logo--sm' : ''}`}>
      <span aria-hidden="true" className="lp-logo__mark" />
      <span className="lp-logo__text">POWERMETRICS</span>
    </span>
  );
}

export function Eyebrow({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <span className={`lp-eyebrow ${className}`}>{children}</span>;
}

export function SectionTitle({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <h2 className={`lp-section-title ${className}`}>{children}</h2>;
}

type Option<T extends string> = { value: T; label: string };

/** Segmented control (Squat / Jump, ES / EN...). */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  size = 'md',
  accentActive = false,
  className = '',
}: {
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  size?: 'sm' | 'md' | 'lg';
  accentActive?: boolean;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={`lp-seg lp-seg--${size} ${className}`}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={`lp-seg__btn ${on ? (accentActive ? 'is-on is-accent' : 'is-on') : ''}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export type Bar = { label: string; height: string; tone: 'top' | 'tired' | 'base' };

/** Bar column chart (velocity per rep, height per jump). */
export function BarChart({ bars, compact = false }: { bars: Bar[]; compact?: boolean }) {
  return (
    <div aria-hidden="true" className={`lp-bars ${compact ? 'lp-bars--compact' : ''}`}>
      {bars.map((b, i) => (
        <div key={i} className="lp-bars__col">
          <span className={`lp-bars__value ${b.tone === 'top' ? 'is-top' : ''}`}>{b.label}</span>
          <div className={`lp-bars__bar is-${b.tone}`} style={{ height: b.height }} />
        </div>
      ))}
    </div>
  );
}

/** Values to bars: the best one in orange, fatigued squat reps (under 80 % of the first) in dark grey. */
export function toBars(values: number[], { isSquat, maxPct = 92 }: { isSquat: boolean; maxPct?: number }): Bar[] {
  const best = Math.max(...values);
  return values.map((v) => {
    const pct = isSquat ? (v / 0.7) * maxPct : ((v - 30) / 13) * maxPct;
    const tired = isSquat && v < values[0] * 0.8;
    return {
      label: isSquat ? v.toFixed(2) : v.toFixed(1),
      height: `${pct}%`,
      tone: v === best ? 'top' : tired ? 'tired' : 'base',
    };
  });
}
