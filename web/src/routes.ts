/** The landing lives at the root; the app (onboarding included) lives under /app. */
const APP = '/app';

export const paths = {
  landing: '/',
  /** Public analysis screen of the landing (no profile needed) */
  landingAnalyze: '/analizar',
  home: APP,
  analyze: `${APP}/analyze`,
  history: `${APP}/history`,
  community: `${APP}/community`,
  welcome: `${APP}/welcome`,
  profile: `${APP}/profile`,
} as const;

export const historyPath = (lift: string) => `${paths.history}?lift=${lift}`;
