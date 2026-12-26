import { plain } from '../core/rules.ts';

/** Findet einen Namen auch gebeugt: „von der Deutschen Post“ nennt „Deutsche Post“. */
export function mentions(text: string, name: string): boolean {
  const words = (s: string) => plain(s).split(/[^\p{L}\p{N}&]+/u).filter(Boolean);
  const inText = words(text);
  return words(name).every((w) => inText.some((t) =>
    t === w || (Math.min(t.length, w.length) >= 4 && Math.abs(t.length - w.length) <= 2 && (t.startsWith(w) || w.startsWith(t)))));
}

export const numbers = (text: string) =>
  [...text.matchAll(/\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?/g)].map(([n]) => Number(n.replaceAll('.', '').replace(',', '.')));

/** Tauscht Namen von Personen gegen Platzhalter und zurück, bevor ein Satz den Rechner verlässt. */
export interface Veil { hide: (text: string) => string; show: (text: string) => string }
/** Für ein Modell auf diesem Rechner bleibt alles, wie es ist. */
export const open: Veil = { hide: (t) => t, show: (t) => t };
