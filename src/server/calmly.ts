import type { LiveEvent, Step } from './protocol.ts';

type Told = Extract<LiveEvent, { type: 'activity' }>;
/** Mehr Schritte liest am Handy niemand nach. Im Logbuch steht alles. */
const stepsTold = 30;

/** Was laufen, gescheitert oder unter den letzten ist. Ob das Lexware-Fenster offen ist, geht das Handy nichts an. */
function shortened({ activity }: Told): Told {
  const { steps } = activity, same = (s: Step) => JSON.stringify([s.work?.id, s.channel, s.text]), missing = new Map<string, number>(), kept: Step[] = [];
  steps.forEach((s, i) => { if (i >= steps.length - stepsTold || s.state !== 'done') kept.push(s); else missing.set(same(s), (missing.get(same(s)) ?? 0) + 1); });
  return { type: 'activity', activity: { ...activity, browserOpen: false, steps: kept.map((s) => {
    const more = s.state === 'done' ? missing.get(same(s)) : undefined;
    missing.delete(more === undefined ? '' : same(s));
    return more === undefined ? s : { ...s, more };
  }) } };
}

/** Darauf wartet der Nutzer: ob etwas läuft, ansteht oder angehalten ist und ob etwas scheiterte. */
const urgent = ({ activity: { steps, ...rest } }: Told) => JSON.stringify([rest, steps.flatMap((s) => (s.state === 'failed' ? [s.id] : []))]);

/**
 * Für Handys: Jeder kleine Schritt ginge sonst mit dem ganzen Stand einzeln verschlüsselt über den Vermittler. So kommt der Stand höchstens alle `everyMs`, der letzte immer, und was eilt, sofort.
 * Alles andere kommt sofort und nie vor dem Stand, der davor galt.
 */
export function calmly(write: (event: LiveEvent) => void, everyMs = 1000): { send: (event: LiveEvent) => void; end: () => void } {
  let held: Told | undefined, timer: NodeJS.Timeout | undefined, last = '', at = -Infinity;
  const out = (event: Told) => {
    clearTimeout(timer);
    timer = held = undefined;
    last = urgent(event);
    at = performance.now();
    write(event);
  };
  return {
    send: (event) => {
      if (event.type !== 'activity') {
        if (held) out(held);
        write(event);
        return;
      }
      const told = shortened(event), left = at + everyMs - performance.now();
      if (left <= 0 || urgent(told) !== last) { out(told); return; }
      held = told;
      timer ??= setTimeout(() => { if (held) out(held); }, left);
    },
    end: () => { clearTimeout(timer); held = undefined; },
  };
}
