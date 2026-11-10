import type { CONTENT, Lang } from './content';

/** The texts of one language; both languages share the same shape. */
export type Copy = (typeof CONTENT)[Lang];
