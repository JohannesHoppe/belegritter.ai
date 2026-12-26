import { type Interval } from './standing.ts';

/** Eine Serie von Rechnungen an einen Kunden. */
export interface SeriesWish { interval: Interval; /** Der erste Tag, immer in der Zukunft. */ first: string; last?: string }
