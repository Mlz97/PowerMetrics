import { describe, expect, it } from 'vitest';
import { analysisErrorMessage } from '../api/errors';
import { CONTENT, failureMessage } from './content';

describe('failureMessage', () => {
  it.each([
    ['VIDEO_TOO_LONG', 'El vídeo dura más de 60 s. Recórtalo a una sola serie, de menos de 60 s, y vuelve a intentarlo.'],
    ['NO_VIDEO_TRACK', 'Ese archivo no contiene vídeo. Súbelo directamente desde la galería (MP4, MOV, M4V o WEBM).'],
    ['VIDEO_UNREADABLE', 'No hemos podido leer el vídeo. Vuelve a exportarlo como MP4 o MOV desde la galería e inténtalo de nuevo.'],
    ['NO_PERSON_DETECTED', 'No te vemos en el vídeo. Grábate con el cuerpo entero en el plano, de lado o a 45º y con buena luz, y vuelve a intentarlo.'],
    ['ANALYSIS_TIMEOUT', 'El análisis ha tardado demasiado. Recorta el vídeo para que solo salga la serie, de menos de 60 s, y vuelve a intentarlo.'],
    ['ANALYSIS_INTERRUPTED', 'El análisis se interrumpió por un reinicio del servidor. Vuelve a subir el vídeo.'],
    ['ANALYSIS_FAILED', 'El análisis del vídeo ha fallado. Revisa los consejos de grabación y vuelve a intentarlo.'],
  ])('explains %s in Spanish', (code, message) => {
    expect(failureMessage('es', code)).toBe(message);
  });

  it.each([
    'VIDEO_TOO_LONG',
    'NO_VIDEO_TRACK',
    'VIDEO_UNREADABLE',
    'NO_PERSON_DETECTED',
    'ANALYSIS_TIMEOUT',
    'ANALYSIS_INTERRUPTED',
    'ANALYSIS_FAILED',
  ])('explains %s in English with the same text as the app', (code) => {
    expect(failureMessage('en', code)).toBe(analysisErrorMessage(code));
  });

  it('falls back to the generic error text for an unknown or missing code', () => {
    expect(failureMessage('es', null)).toBe(CONTENT.es.analyze.errorBody);
    expect(failureMessage('es', 'SOMETHING_NEW')).toBe(CONTENT.es.analyze.errorBody);
    expect(failureMessage('en', null)).toBe(CONTENT.en.analyze.errorBody);
    expect(failureMessage('en', 'toString')).toBe(CONTENT.en.analyze.errorBody);
  });
});

describe('video retention texts', () => {
  it('say the video is deleted as soon as the analysis ends', () => {
    expect(CONTENT.es.analyze.privacy).toBe('El vídeo se borra en cuanto termina el análisis. Solo guardamos las métricas.');
    expect(CONTENT.en.analyze.privacy).toBe('Your video is deleted as soon as the analysis ends. We only keep the metrics.');
  });

  it('no longer promise a 7-day retention or the analyzed video back', () => {
    const all = JSON.stringify(CONTENT);
    for (const promise of ['7 días', '7 days', 'vídeo analizado', 'analyzed video']) {
      expect(all).not.toContain(promise);
    }
  });

  it('keep the upload limit texts', () => {
    expect(CONTENT.es.analyze.tooLong).toBe('El vídeo dura más de 60 s: recórtalo a una serie.');
    expect(CONTENT.en.analyze.tooLong).toBe('The video is longer than 60 s: trim it to one set.');
  });
});
