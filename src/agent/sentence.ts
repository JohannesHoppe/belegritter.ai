import type { Known } from '../core/aliases.ts';
export const numbers = (text: string) =>
  [...text.matchAll(/\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?/g)].map(([n]) => Number(n.replaceAll('.', '').replace(',', '.')));

/** Tauscht Namen von Personen gegen Platzhalter und zurück, bevor ein Satz den Rechner verlässt. */
export interface Veil { hide: (text: string) => string; show: (text: string) => string; /** Merkt sich, wen er verstecken soll. */ learn?: (people: Known[]) => void }
/** Für ein Modell auf diesem Rechner bleibt alles, wie es ist. */
export const open: Veil = { hide: (t) => t, show: (t) => t };
