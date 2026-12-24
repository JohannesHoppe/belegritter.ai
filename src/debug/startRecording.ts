/** Werkzeug für die Entwicklung, kein Teil der Anwendung: docs/mitschnitt.md. */
import type { BrowserContext } from 'playwright-core';
import { Recorder, recorded } from './recorder.ts';
import { watchWindow } from './watchWindow.ts';

interface Step { id: number; channel: string; text: string; state: string }
type LiveEvent = { type: 'activity'; activity: { steps: Step[]; running?: { job: string; stopping: boolean } } } | { type: 'frame'; jpeg: string } | { type: 'changed' };

export interface Recording {
  folder: string;
  /** Lässt jeden Aufruf mitschreiben. */
  watch<T extends object>(target: T, name: string): T;
  /** Eine Entscheidung mit allem, worauf sie beruht. */
  note(kind: string, data: Record<string, unknown>): void;
  prepare(context: BrowserContext): Promise<void>;
  follow(live: { subscribe(listener: (event: LiveEvent) => void): unknown }): void;
}

export function startRecording(directory: string, about: Record<string, unknown>): Recording {
  const recorder = new Recorder(directory);
  recorder.add('start', about);
  let picture: string | undefined;
  return {
    folder: recorder.folder,
    watch: (target, name) => recorded(target, name, recorder),
    note: (kind, data) => { recorder.add(kind, data); },
    prepare: watchWindow(recorder, () => picture),
    follow(live) {
      const known = new Map<number, string>();
      let running = '';
      live.subscribe((event) => {
        if (event.type === 'frame') { picture = event.jpeg; return; }
        if (event.type !== 'activity') return;
        const { job, stopping } = event.activity.running ?? {};
        const now = job ? `${job}${stopping ? ', hält an' : ''}` : '';
        if (now !== running) recorder.add('job', { running: now || 'nichts' });
        running = now;
        for (const { id, channel, text, state } of event.activity.steps) {
          if (known.get(id) === state) continue;
          known.set(id, state);
          recorder.add('step', { step: id, channel, text, state });
          if (state === 'failed') recorder.trouble(text);
        }
      });
    },
  };
}
