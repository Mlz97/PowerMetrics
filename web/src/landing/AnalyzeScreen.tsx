import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { createSession, getSession, uploadVideo } from '../api/client';
import { failureCodeOf, runAnalysis, type AnalysisApi } from '../hooks/analysisRun';
import { readVideoDuration } from '../hooks/readVideoDuration';
import { paths } from '../routes';
import '../styles/analyze.css';
import { fileProblem, toLandingResult, type FileProblem, type LandingResult } from './analyzeResult';
import { failureMessage, type Lift } from './content';
import type { Copy } from './copy';
import { useLandingCopy } from './LandingPage';
import { BarChart, Eyebrow, Segmented, type Bar } from './ui';

const HEIGHT_MIN = 120;
const HEIGHT_MAX = 230;
const VELOCITY_UNIT = 'm/s';

const api: AnalysisApi = { readVideoDuration, createSession, uploadVideo, getSession };

type Copy_ = Copy['analyze'];
type Phase = 'idle' | 'running' | 'done' | 'error';
type Stage = 'upload' | 'track';

const fmt = (n: number, d = 0) => n.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
const fileSize = (b: number) => (b > 1024 * 1024 ? `${fmt(b / 1024 / 1024, 1)} MB` : `${fmt(b / 1024)} KB`);

/* ---------- Fields ---------- */

function Field({
  label,
  hint,
  error,
  htmlFor,
  children,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="lp-an-field">
      <label htmlFor={htmlFor} className="lp-an-label">
        {label}
      </label>
      {children}
      {error ? (
        <span role="alert" className="lp-an-error">
          {error}
        </span>
      ) : (
        hint && <span className="lp-an-hint">{hint}</span>
      )}
    </div>
  );
}

function Stepper({
  id,
  value,
  onChange,
  step,
  min,
  max,
  unit,
  placeholder,
  decLabel,
  incLabel,
  invalid = false,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  step: number;
  min: number;
  max: number;
  unit: string;
  placeholder?: string;
  decLabel: string;
  incLabel: string;
  invalid?: boolean;
}) {
  const num = value === '' ? null : Number(value);
  const bump = (dir: number) => {
    const base = num ?? min;
    onChange(String(Math.min(max, Math.max(min, +(base + dir * step).toFixed(1)))));
  };
  return (
    <div className={`lp-an-stepper ${invalid ? 'is-invalid' : ''}`}>
      <button type="button" aria-label={decLabel} onClick={() => bump(-1)} className="lp-an-stepper__btn">
        −
      </button>
      <div className="lp-an-stepper__value">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min={min}
          max={max}
          step={step}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={invalid || undefined}
        />
        <span>{unit}</span>
      </div>
      <button type="button" aria-label={incLabel} onClick={() => bump(1)} className="lp-an-stepper__btn">
        +
      </button>
    </div>
  );
}

function Dropzone({
  a,
  file,
  previewUrl,
  onFile,
  invalid,
  disabled,
}: {
  a: Copy_;
  file: File | null;
  previewUrl: string | null;
  onFile: (file: File) => void;
  invalid: boolean;
  disabled: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const inputId = useId();

  const input = (
    <input
      ref={inputRef}
      id={inputId}
      type="file"
      accept="video/*"
      className="lp-sr-only"
      disabled={disabled}
      onChange={(e) => {
        const picked = e.target.files?.[0];
        if (picked) onFile(picked);
        e.target.value = '';
      }}
    />
  );

  if (file) {
    return (
      <div className="lp-an-file">
        {input}
        <video src={previewUrl ?? undefined} muted playsInline preload="metadata" aria-hidden="true" className="lp-an-file__preview" />
        <div className="lp-an-file__info">
          <span className="lp-an-file__name">{file.name}</span>
          <span className="lp-an-file__size">{fileSize(file.size)}</span>
        </div>
        <button type="button" disabled={disabled} onClick={() => inputRef.current?.click()} className="lp-an-file__change">
          {a.change}
        </button>
      </div>
    );
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const dropped = e.dataTransfer.files?.[0];
        if (!disabled && dropped) onFile(dropped);
      }}
      className={`lp-an-drop lp-stripes ${over ? 'is-over' : invalid ? 'is-invalid' : ''}`}
    >
      {input}
      <span aria-hidden="true" className="lp-an-drop__icon">
        ↑
      </span>
      <span className="lp-an-drop__title">{a.drop}</span>
      <span className="lp-an-drop__or">{a.dropOr}</span>
      <label htmlFor={inputId} className="lp-an-drop__choose">
        {a.choose}
      </label>
      <span className="lp-an-drop__hint">{a.dropHint}</span>
    </div>
  );
}

/* ---------- Result panel ---------- */

function resultBars(result: LandingResult): Bar[] {
  const isSquat = result.exercise === 'squat';
  const best = Math.max(...result.values);
  const ceil = isSquat ? Math.max(0.8, best * 1.12) : best * 1.12;
  return result.values.map((v) => ({
    label: isSquat ? fmt(v, 2) : fmt(v, 1),
    height: `${ceil > 0 ? (v / ceil) * 100 : 0}%`,
    tone: v === best ? 'top' : isSquat && v < result.values[0] * 0.8 ? 'tired' : 'base',
  }));
}

function statCards(a: Copy_, result: LandingResult) {
  if (result.exercise === 'squat') {
    const s = result.stats;
    return [
      { k: a.stats.meanVelocity, v: `${fmt(s.meanVelocity, 2)} ${VELOCITY_UNIT}` },
      { k: a.stats.velocityLoss, v: `${s.velocityLoss}%`, accent: s.velocityLoss >= 20 },
      { k: a.stats.bestVelocity, v: `${fmt(s.bestVelocity, 2)} ${VELOCITY_UNIT}` },
      { k: a.stats.count, v: String(s.count) },
    ];
  }
  const s = result.stats;
  return [
    { k: a.stats.bestHeight, v: `${fmt(s.bestHeight, 1)} cm`, accent: true },
    { k: a.stats.flightTime, v: s.flightTime == null ? '—' : `${fmt(s.flightTime)} ms` },
    { k: a.stats.meanHeight, v: `${fmt(s.meanHeight, 1)} cm` },
    { k: a.stats.countJump, v: String(s.count) },
  ];
}

function resultNote(a: Copy_, result: LandingResult) {
  if (result.exercise === 'jump') return a.notes.jump(result.stats.bestIndex + 1);
  const loss = result.stats.velocityLoss;
  return (loss >= 20 ? a.notes.lossHigh : a.notes.lossLow)(loss);
}

function ResultPanel({
  a,
  phase,
  progress,
  stage,
  exercise,
  result,
  errorText,
  onRetry,
  onReset,
}: {
  a: Copy_;
  phase: Phase;
  progress: number;
  stage: Stage;
  exercise: Lift;
  result: LandingResult | null;
  errorText: string;
  onRetry: () => void;
  onReset: () => void;
}) {
  const stageLabel = (exercise === 'jump' && stage === 'track' ? a.stagesJump.track : null) ?? a.stages[stage];
  const uploading = stage === 'upload';

  return (
    <div className="lp-an-panel">
      <div className="lp-an-panel__head">
        <span className="lp-an-panel__title">{a.resultTitle}</span>
      </div>

      <div aria-live="polite" className="lp-contents">
        {(phase === 'idle' || phase === 'error') && (
          <div className="lp-an-screen lp-stripes">
            {phase === 'idle' ? (
              <>
                <span className="lp-an-screen__title">{a.emptyTitle}</span>
                <span className="lp-an-screen__body">{a.emptyBody}</span>
              </>
            ) : (
              <>
                <span className="lp-an-screen__title">{a.errorTitle}</span>
                <span className="lp-an-screen__body">{errorText}</span>
                <button type="button" onClick={onRetry} className="lp-an-retry">
                  {a.retry}
                </button>
              </>
            )}
          </div>
        )}

        {phase === 'running' && (
          <div className="lp-an-screen lp-stripes">
            {uploading && <span className="lp-an-progress__pct">{Math.round(progress)}%</span>}
            <div
              role="progressbar"
              aria-label={stageLabel}
              aria-valuenow={uploading ? Math.round(progress) : undefined}
              aria-valuemin={0}
              aria-valuemax={100}
              className={`lp-an-progress ${uploading ? '' : 'is-indeterminate'}`}
            >
              <div className="lp-an-progress__fill" style={uploading ? { width: `${progress}%` } : undefined} />
            </div>
            <span className="lp-an-progress__stage">{stageLabel}…</span>
          </div>
        )}

        {phase === 'done' && result && (
          <>
            <div className="lp-an-stats">
              {statCards(a, result).map((s) => (
                <div key={s.k} className="lp-an-stat">
                  <span className="lp-an-stat__k">{s.k}</span>
                  <span className={`lp-an-stat__v ${s.accent ? 'is-accent' : ''}`}>{s.v}</span>
                </div>
              ))}
            </div>
            {result.values.length > 0 && (
              <div className="lp-an-reps">
                <span className="lp-an-reps__title">{a.repsTitle[result.exercise]}</span>
                <div className="lp-an-reps__plot">
                  <BarChart bars={resultBars(result)} compact />
                </div>
                <div aria-hidden="true" className="lp-chart__axis">
                  {result.values.map((_, i) => (
                    <span key={i}>
                      {result.exercise === 'squat' ? 'R' : 'J'}
                      {i + 1}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {result.values.length > 0 && <p className="lp-chart__note">{resultNote(a, result)}</p>}
            <div className="lp-an-footer">
              <span className="lp-an-hint">{a.privacy}</span>
              <button type="button" onClick={onReset} className="lp-btn lp-btn--ghost lp-btn--small">
                {a.again}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/* ---------- Page ---------- */

export function AnalyzeScreen() {
  const { t, lang } = useLandingCopy();
  const a = t.analyze;
  const [exercise, setExercise] = useState<Lift>('squat');
  const [load, setLoad] = useState('100');
  const [height, setHeight] = useState('175');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileError, setFileError] = useState<FileProblem | null>(null);

  const [phase, setPhase] = useState<Phase>('idle');
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState<Stage>('upload');
  const [result, setResult] = useState<LandingResult | null>(null);
  const [failureCode, setFailureCode] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  const heightNum = Number(height);
  const heightInvalid = height === '' || !(heightNum >= HEIGHT_MIN && heightNum <= HEIGHT_MAX);
  const running = phase === 'running';
  const canSubmit = file != null && !heightInvalid && !running;

  // Free the local preview URLs and stop a running analysis when leaving
  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);
  useEffect(() => () => abortRef.current?.abort(), []);

  const onFile = async (picked: File) => {
    const problem = fileProblem(picked, await readVideoDuration(picked));
    setFileError(problem);
    if (problem) return;
    setFile(picked);
    setPreviewUrl(URL.createObjectURL(picked));
    if (!running) {
      setPhase('idle');
      setResult(null);
    }
  };

  const run = async () => {
    if (!canSubmit || !file) return;
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setPhase('running');
    setProgress(0);
    setStage('upload');
    setResult(null);
    setFailureCode(null);
    if (window.matchMedia('(max-width: 1023px)').matches) {
      resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    try {
      const session = await runAnalysis(
        api,
        file,
        exercise === 'squat' ? 'SQUAT' : 'VERTICAL_JUMP',
        { heightCm: heightNum, weightKg: exercise === 'squat' && load !== '' ? Number(load) : null },
        ctrl.signal,
        (event) => {
          if (event.type === 'progress') setProgress(event.fraction * 100);
          else setStage('track');
        },
      );
      setResult(toLandingResult(session));
      setPhase('done');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') setPhase('idle');
      else {
        console.error(err);
        setFailureCode(failureCodeOf(err));
        setPhase('error');
      }
    }
  };

  const reset = () => {
    setPhase('idle');
    setResult(null);
    setFile(null);
    setPreviewUrl(null);
  };

  return (
    <main className="lp-an">
      <div className="lp-container">
        <Link to={paths.landing} className="lp-an-back">
          <span aria-hidden="true">←</span> {a.back}
        </Link>

        <div className="lp-an-grid">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run();
            }}
            className="lp-an-form"
            noValidate
          >
            <div>
              <Eyebrow>{a.tag}</Eyebrow>
              <h1 className="lp-an-title">{a.title}</h1>
              <p className="lp-an-body">{a.body}</p>
            </div>

            <fieldset disabled={running} className="lp-an-fieldset">
              <legend className="lp-sr-only">{a.title}</legend>

              <div className="lp-an-field">
                <span className="lp-an-label">{a.exercise}</span>
                <Segmented
                  size="lg"
                  label={a.exercise}
                  value={exercise}
                  onChange={setExercise}
                  options={[
                    { value: 'squat', label: t.lifts.squat },
                    { value: 'jump', label: t.lifts.jump },
                  ]}
                  className="lp-seg--full"
                />
              </div>

              {exercise === 'squat' && (
                <Field label={a.load} hint={a.loadHint} htmlFor="pm-load">
                  <Stepper
                    id="pm-load"
                    value={load}
                    onChange={setLoad}
                    step={2.5}
                    min={0}
                    max={500}
                    unit="kg"
                    placeholder={a.loadPlaceholder}
                    decLabel={`${a.load} −2.5 kg`}
                    incLabel={`${a.load} +2.5 kg`}
                  />
                </Field>
              )}

              <Field
                label={a.height}
                hint={a.heightHint}
                error={height !== '' && heightInvalid ? a.heightError : null}
                htmlFor="pm-height"
              >
                <Stepper
                  id="pm-height"
                  value={height}
                  onChange={setHeight}
                  step={1}
                  min={HEIGHT_MIN}
                  max={HEIGHT_MAX}
                  unit="cm"
                  decLabel={`${a.height} −1 cm`}
                  incLabel={`${a.height} +1 cm`}
                  invalid={height !== '' && heightInvalid}
                />
              </Field>

              <div className="lp-an-field">
                <span className="lp-an-label">{a.video}</span>
                <Dropzone
                  a={a}
                  file={file}
                  previewUrl={previewUrl}
                  onFile={(f) => void onFile(f)}
                  invalid={fileError != null}
                  disabled={running}
                />
                {fileError && (
                  <span role="alert" className="lp-an-error">
                    {a[fileError]}
                  </span>
                )}
              </div>
            </fieldset>

            {running ? (
              <button type="button" onClick={() => abortRef.current?.abort()} className="lp-btn lp-btn--ghost lp-btn--block">
                {a.cancel}
              </button>
            ) : (
              <button type="submit" disabled={!canSubmit} className="lp-btn lp-btn--primary lp-btn--block">
                {a.submit} <span aria-hidden="true">→</span>
              </button>
            )}

            <div className="lp-an-tips">
              <span className="lp-eyebrow lp-eyebrow--sm">{a.tipsTitle.toUpperCase()}</span>
              <ol>
                {a.tips[exercise].map((tip, i) => (
                  <li key={tip}>
                    <span className="lp-points__n">{String(i + 1).padStart(2, '0')}</span>
                    {tip}
                  </li>
                ))}
              </ol>
            </div>
          </form>

          <div ref={resultRef} className="lp-an-result">
            <ResultPanel
              a={a}
              phase={phase}
              progress={progress}
              stage={stage}
              exercise={result?.exercise ?? exercise}
              result={result}
              errorText={failureMessage(lang, failureCode)}
              onRetry={() => void run()}
              onReset={reset}
            />
          </div>
        </div>
      </div>
    </main>
  );
}
