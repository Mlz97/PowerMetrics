import { describe, expect, it } from 'vitest';
import { historyPath, paths } from './routes';

describe('routes', () => {
  it('serves the landing at the root', () => {
    expect(paths.landing).toBe('/');
  });

  it('keeps every app screen under /app', () => {
    expect(paths).toMatchObject({
      home: '/app',
      analyze: '/app/analyze',
      history: '/app/history',
      community: '/app/community',
      welcome: '/app/welcome',
      profile: '/app/profile',
    });
  });

  it('serves the public analysis screen next to the landing', () => {
    expect(paths.landingAnalyze).toBe('/analizar');
  });

  it('links the history filtered by lift', () => {
    expect(historyPath('SQUAT')).toBe('/app/history?lift=SQUAT');
  });
});
