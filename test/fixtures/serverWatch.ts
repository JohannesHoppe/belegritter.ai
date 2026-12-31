/**
 * Läuft per `--import` im Server der nachgestellten Strecke mit und meldet dem Test jede Sekunde, was dort offen ist und ob er stand.
 * Der Test merkt sich die letzte Meldung: Steht der Server, kann er selbst nichts mehr sagen, und genau dann bleibt sie aus.
 */
import { subscribe } from 'node:diagnostics_channel';
import type { IncomingMessage } from 'node:http';

/** `stalls`: wie lange die Ereignisschleife in den letzten zwei Minuten am Stück stand. `slow`: beantwortete Anfragen, die länger als zwei Sekunden brauchten, ohne den Ereignisstrom, der immer offen bleibt. */
export interface ServerReport { open: { what: string; ms: number }[]; slow: { what: string; ms: number; at: number }[]; stalls: { ms: number; at: number }[]; /** Wer wann das Gespräch oder den Ereignisstrom wollte und wann das endete. */ talk: { what: string; at: number; ended?: number }[] }

const recent = 120_000, open = new Map<IncomingMessage, number>();
let slow: ServerReport['slow'] = [], stalls: ServerReport['stalls'] = [], last = performance.now(), talk: ServerReport['talk'] = [];

/** Nur der Weg. In der Adresse hinter dem Fragezeichen kann ein Schlüssel stehen. */
const what = (req: IncomingMessage) => `${req.method} ${req.url?.split(/[?#]/)[0]}`;
subscribe('http.server.request.start', (message) => {
  const { request, response } = message as { request: IncomingMessage; response: NodeJS.EventEmitter };
  // Für die Gegenprobe: Auf diesen Weg geht nie eine Antwort hinaus.
  if (process.env.STUMMER_WEG && request.url === process.env.STUMMER_WEG) Object.assign(response, { write: () => true, end: () => response, flushHeaders: () => {} });
  const from = performance.now();
  open.set(request, from);
  // Für das Handy fragt der eigene Rechner, nicht ein Browser.
  const one: ServerReport['talk'][number] = { what: `${what(request)} für ${request.headers['user-agent']?.includes('Mozilla') ? 'den Rechner' : 'das Handy'}`, at: Date.now() };
  if (/\/api\/(chat|events)$/.test(what(request))) talk.push(one);
  response.once('close', () => {
    open.delete(request);
    one.ended = Date.now();
    const ms = performance.now() - from;
    if (ms > 2000 && !what(request).endsWith('/events')) slow.push({ what: what(request), ms, at: Date.now() });
  });
});

setInterval(() => {
  const now = performance.now(), late = now - last - 100;
  last = now;
  if (late > 250) stalls.push({ ms: late, at: Date.now() });
}, 100).unref();
setInterval(() => {
  const since = Date.now() - recent, now = performance.now();
  slow = slow.filter((s) => s.at > since); stalls = stalls.filter((s) => s.at > since); talk = talk.filter((t) => t.at > since || !t.ended);
  process.send?.({ open: [...open].map(([request, from]) => ({ what: what(request), ms: now - from })), slow, stalls, talk } satisfies ServerReport);
}, 1000).unref();
