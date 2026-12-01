import { describe, expect, it } from 'vitest';
import type { AnalysisSession } from '../domain/types';
import { fileProblem, toLandingResult, velocityLossPct } from './analyzeResult';

const squat = (over: Partial<AnalysisSession> = {}): AnalysisSession => ({
  id: 7,
  exerciseType: 'SQUAT',
  state: 'FINISHED',
  createdAt: null,
  errorCode: null,
  totalReps: 4,
  avgConcentricVelocity: 0.55,
  reps: [
    { repNumber: 1, valid: true, minHipAngle: null, minKneeAngle: null, concentricVelocity: 0.6 },
    { repNumber: 2, valid: true, minHipAngle: null, minKneeAngle: null, concentricVelocity: 0.62 },
    { repNumber: 3, valid: false, minHipAngle: null, minKneeAngle: null, concentricVelocity: null },
    { repNumber: 4, valid: true, minHipAngle: null, minKneeAngle: null, concentricVelocity: 0.465 },
  ],
  ...over,
});

const jump = (over: Partial<AnalysisSession> = {}): AnalysisSession => ({
  id: 9,
  exerciseType: 'VERTICAL_JUMP',
  state: 'FINISHED',
  createdAt: null,
  errorCode: null,
  totalJumps: 3,
  bestJumpHeightCm: 41.2,
  avgJumpHeightCm: 39.9,
  jumps: [
    { jumpNumber: 1, flightTime: 0.56, heightFlightCm: 38.4, takeoffVelocity: null, minKneeAngle: null, countermovementDepthCm: null, heightDisplacementCm: null, peakPowerW: null },
    { jumpNumber: 2, flightTime: 0.58, heightFlightCm: 41.2, takeoffVelocity: null, minKneeAngle: null, countermovementDepthCm: null, heightDisplacementCm: null, peakPowerW: null },
    { jumpNumber: 3, flightTime: null, heightFlightCm: 40.1, takeoffVelocity: null, minKneeAngle: null, countermovementDepthCm: null, heightDisplacementCm: null, peakPowerW: null },
  ],
  ...over,
});

describe('velocityLossPct', () => {
  it('measures the drop from the best rep to the last one', () => {
    expect(velocityLossPct([0.6, 0.62, 0.465])).toBe(25);
  });

  it('is zero with fewer than two reps', () => {
    expect(velocityLossPct([0.6])).toBe(0);
    expect(velocityLossPct([])).toBe(0);
  });
});

describe('toLandingResult', () => {
  it('maps a squat session to per-rep velocities, skipping reps without velocity', () => {
    expect(toLandingResult(squat())).toEqual({
      exercise: 'squat',
      values: [0.6, 0.62, 0.465],
      stats: { meanVelocity: 0.55, bestVelocity: 0.62, velocityLoss: 25, count: 4 },
    });
  });

  it('returns metrics only, never a video link', () => {
    expect(toLandingResult(squat())).not.toHaveProperty('videoUrl');
    expect(toLandingResult(jump())).not.toHaveProperty('videoUrl');
  });

  it('falls back to the rep values when the session has no totals', () => {
    const result = toLandingResult(squat({ avgConcentricVelocity: null, totalReps: null }));
    expect(result.stats).toMatchObject({ meanVelocity: (0.6 + 0.62 + 0.465) / 3, count: 3 });
  });

  it('maps a jump session to heights, with the flight time of the best jump in ms', () => {
    expect(toLandingResult(jump())).toEqual({
      exercise: 'jump',
      values: [38.4, 41.2, 40.1],
      stats: { bestHeight: 41.2, meanHeight: 39.9, flightTime: 580, count: 3, bestIndex: 1 },
    });
  });

  it('leaves the flight time empty when the best jump has none', () => {
    const result = toLandingResult(jump({ jumps: [jump().jumps![2]], bestJumpHeightCm: 40.1 }));
    expect(result.stats).toMatchObject({ flightTime: null, bestIndex: 0 });
  });
});

describe('fileProblem', () => {
  const mb = 1024 * 1024;

  it('accepts a short video under the size limit', () => {
    expect(fileProblem({ type: 'video/mp4', size: 50 * mb }, 20)).toBeNull();
  });

  it('rejects files that are not videos', () => {
    expect(fileProblem({ type: 'image/png', size: mb }, null)).toBe('badType');
  });

  it('rejects videos over the 200 MB backend limit', () => {
    expect(fileProblem({ type: 'video/quicktime', size: 200 * mb + 1 }, 10)).toBe('tooBig');
    expect(fileProblem({ type: 'video/quicktime', size: 200 * mb }, 10)).toBeNull();
  });

  it('rejects videos over 60 s, and lets through an unknown duration', () => {
    expect(fileProblem({ type: 'video/mp4', size: mb }, 61)).toBe('tooLong');
    expect(fileProblem({ type: 'video/mp4', size: mb }, 60)).toBeNull();
    expect(fileProblem({ type: 'video/mp4', size: mb }, null)).toBeNull();
  });
});
