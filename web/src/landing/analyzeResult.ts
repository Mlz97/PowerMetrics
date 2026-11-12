import { processedVideoUrl } from '../api/client';
import { MAX_UPLOAD_BYTES, MAX_VIDEO_SECONDS } from '../api/uploadRules';
import type { AnalysisSession } from '../domain/types';
import type { Lift } from './content';

export type SquatStats = { meanVelocity: number; bestVelocity: number; velocityLoss: number; count: number };
export type JumpStats = {
  bestHeight: number;
  meanHeight: number;
  /** Flight time of the best jump, in ms */
  flightTime: number | null;
  count: number;
  /** Position of the best jump in `values` */
  bestIndex: number;
};

/** What the landing result panel shows; `values` are rep velocities (1/s) or jump heights (cm). */
export type LandingResult =
  | { exercise: Extract<Lift, 'squat'>; videoUrl: string; values: number[]; stats: SquatStats }
  | { exercise: Extract<Lift, 'jump'>; videoUrl: string; values: number[]; stats: JumpStats };

const present = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);
const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0);

/** Velocity loss in %: from the best rep to the last one, the usual VBT cut-off measure. */
export function velocityLossPct(values: number[]): number {
  if (values.length < 2) return 0;
  const best = Math.max(...values);
  return best > 0 ? Math.round(((best - values[values.length - 1]) / best) * 100) : 0;
}

export function toLandingResult(session: AnalysisSession): LandingResult {
  const videoUrl = processedVideoUrl(session.id);
  if (session.exerciseType === 'VERTICAL_JUMP') {
    const jumps = (session.jumps ?? []).filter((j) => present(j.heightFlightCm));
    const values = jumps.map((j) => j.heightFlightCm as number);
    const best = values.length ? Math.max(...values) : 0;
    const bestIndex = values.indexOf(best);
    const bestFlight = jumps[bestIndex]?.flightTime;
    return {
      exercise: 'jump',
      videoUrl,
      values,
      stats: {
        bestHeight: session.bestJumpHeightCm ?? best,
        meanHeight: session.avgJumpHeightCm ?? mean(values),
        flightTime: present(bestFlight) ? Math.round(bestFlight * 1000) : null,
        count: session.totalJumps ?? values.length,
        bestIndex: Math.max(0, bestIndex),
      },
    };
  }
  const values = (session.reps ?? []).map((r) => r.concentricVelocity).filter(present);
  return {
    exercise: 'squat',
    videoUrl,
    values,
    stats: {
      meanVelocity: session.avgConcentricVelocity ?? mean(values),
      bestVelocity: values.length ? Math.max(...values) : 0,
      velocityLoss: velocityLossPct(values),
      count: session.totalReps ?? values.length,
    },
  };
}

export type FileProblem = 'badType' | 'tooBig' | 'tooLong';

/** Checks a picked video against the backend limits before uploading; null when it can go. */
export function fileProblem(file: { type: string; size: number }, durationSeconds: number | null): FileProblem | null {
  if (!file.type.startsWith('video/')) return 'badType';
  if (file.size > MAX_UPLOAD_BYTES) return 'tooBig';
  if (durationSeconds != null && durationSeconds > MAX_VIDEO_SECONDS) return 'tooLong';
  return null;
}
