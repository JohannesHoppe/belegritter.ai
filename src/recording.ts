/** Werkzeug für die Entwicklung, kein Teil der Anwendung: docs/mitschnitt.md. Zeigt oder löscht Mitschnitte. */
import { createReadStream } from 'node:fs';
import { readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import type { Recorded } from './debug/recorder.ts';
import { recordingDir } from './settings.ts';

const usage = `So geht es:
  npm run mitschnitt -- zeigen [--ab 120]   der letzte Mitschnitt, eine Zeile je Ereignis
  npm run mitschnitt -- loeschen            alle Mitschnitte löschen
Mit --testkonto gelten die Mitschnitte aus dem Testkonto.`;

const short = (value: unknown, length = 160) => { const text = typeof value === 'string' ? value : JSON.stringify(value) ?? ''; return text.length > length ? `${text.slice(0, length)}…` : text; };

export function showEvent({ nr, at, kind, ...event }: Recorded): string {
  const told = kind === 'call' ? `${String(event['what'])}(${short(event['args'], 100).slice(1, -1)}) ${event['error'] ? `FEHLER ${short((event['error'] as Error).message)}` : event['sameAs'] ? `wie ${String(event['sameAs'])}` : `= ${short(event['result'])}`}`
    : kind === 'begin' ? `${String(event['what'])}(${short(event['args'], 100).slice(1, -1)}) …`
    : kind === 'step' ? `${String(event['state'])}: ${String(event['text'])}`
    : kind === 'remark' ? `»${String(event['text'])}« auf ${String(event['page'])}`
    : kind === 'ui' && event['did'] !== 'text' ? `${String(event['did'])} ${String(event['name'] ?? short(event['text'] ?? ''))}${event['value'] === undefined ? '' : ` = ${String(event['value'])}`} auf ${String(event['page'])}`
    : kind === 'model' ? `${String(event['ms'])} ms = ${short(event['answered'], 220)}`
    : short(event, 240);
  return `${String(nr).padStart(5)} ${at.slice(11, 19)} ${kind.padEnd(8)} ${told}`.replaceAll('\n', ' ');
}

if (import.meta.main) {
  try {
    const args = process.argv.slice(2);
    const directory = recordingDir(args.includes('--testkonto'));
    const [command, ...rest] = args.filter((a) => a !== '--testkonto');
    const from = command === 'zeigen' && rest[0] === '--ab' && rest.length === 2 ? Number(rest[1]) : rest.length === 0 ? 0 : NaN;
    if (Number.isNaN(from)) throw new Error(usage);
    const all = (await readdir(directory).catch(() => [])).sort();
    if (command === 'loeschen') {
      await rm(directory, { recursive: true, force: true });
      console.log(all.length === 0 ? 'Es gibt keine Mitschnitte.' : `${all.length} gelöscht: ${all.join(', ')}`);
    } else if (command === 'zeigen') {
      const last = all.at(-1);
      if (!last) throw new Error('Es gibt keinen Mitschnitt.');
      console.log(join(directory, last));
      for await (const line of createInterface({ input: createReadStream(join(directory, last, 'ereignisse.jsonl')) })) {
        const event = JSON.parse(line) as Recorded;
        if (event.nr >= from) console.log(showEvent(event));
      }
    } else throw new Error(usage);
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}
