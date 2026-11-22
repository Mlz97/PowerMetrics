import type { Lang } from './content';

export const LANG_KEY = 'pm-lang';

/** Saved choice first, then the browser language; Spanish only for es-*, English otherwise. */
export function pickLanguage(saved: string | null, browser: string | undefined): Lang {
  if (saved === 'es' || saved === 'en') return saved;
  return browser?.startsWith('es') ? 'es' : 'en';
}

export function initialLanguage(): Lang {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(LANG_KEY);
  } catch {
    /* localStorage unavailable (private mode, blocked storage) */
  }
  return pickLanguage(saved, typeof navigator === 'undefined' ? undefined : navigator.language);
}

export function saveLanguage(lang: Lang) {
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    /* ignore */
  }
}
