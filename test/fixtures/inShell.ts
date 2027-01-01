import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after } from 'node:test';
import { showLexwareIn } from '../../src/browser.ts';
import type { LexwareNews } from '../../src/core/lexwareLine.ts';
import type { FromShell, Shell, ToShell } from '../../src/server/accessStore.ts';
import { lexwareIn } from '../../src/server/lexwareLine.ts';
import type { LexwareShown, Place } from '../../src/server/protocol.ts';
import { removeWaiting } from './removeFolder.ts';

let running = 0;

/** Ab hier öffnet `openBrowser` Lexware in der Hülle statt in Chrome. Mit `watched` arbeitet er immer in der Seite, die der Nutzer vor sich hat, auch wo der Test sie nicht braucht. Zwei Hüllen nacheinander mit demselben `home` sind ein Neustart. */
export async function inShell(watched = false, home = mkdtempSync(join(tmpdir(), 'belegritter-huelle-'))): Promise<{ place(place: Place | null): void; click(x: number, y: number): void; closeExtra(): void; lock(locked: boolean): void; shown(): LexwareShown | null; news: LexwareNews[]; end(): void; /** Beendet die Hülle wie ein Nutzer und sagt, ob sie das ohne Fehler schafft. */ quit(): Promise<number | null> }> {
  const child: ChildProcess = spawn(createRequire(import.meta.url)('electron') as unknown as string, [join(import.meta.dirname, 'lexwareShell.ts'), '--use-mock-keychain', `--user-data-dir=${home}`, '--use-mock-keychain', ...(process.env['CI'] && process.platform === 'linux' ? ['--no-sandbox'] : [])], { stdio: ['ignore', 'inherit', 'pipe', 'ipc'] });
  const ears = new Map<(event: { data: FromShell }) => void, (message: object) => void>(), news: LexwareNews[] = [];
  let shown: LexwareShown | null = null, said = '';
  child.stderr?.on('data', (text: Buffer) => { said += String(text); });
  const shell: Shell = {
    postMessage: (message: ToShell) => { if (child.connected) child.send(message); },
    on: (_event, listener) => { const ear = (message: object) => { if ('lexware' in message) listener({ data: message as FromShell }); }; ears.set(listener, ear); child.on('message', ear); },
    off: (_event, listener) => { const ear = ears.get(listener); if (ear) child.off('message', ear); ears.delete(listener); },
  };
  child.setMaxListeners(100);
  await new Promise<void>((resolve, reject) => {
    child.once('exit', () => { reject(new Error(`Die Hülle ging nicht auf: ${said.slice(-800)}`)); });
    child.on('message', (message: object) => {
      if ('ready' in message) resolve();
      if ('shown' in message) shown = message.shown as LexwareShown | null;
      if ('lexware' in message && !('heard' in (message.lexware as object))) news.push(message.lexware as LexwareNews);
    });
  });
  const over = new Promise<number | null>((resolve) => child.once('exit', resolve));
  running++;
  // Offen hielte die Hülle den fertigen Testlauf fest. Solange noch eine andere läuft, hält die ihre Profile offen.
  if (process.env['NODE_TEST_CONTEXT']) after(async () => { child.kill(); await over; if (--running === 0) await removeWaiting(); });
  process.once('exit', () => { child.kill(); });
  child.once('exit', (code) => { if (code) throw new Error(`Die Hülle ist gescheitert: ${said.slice(-800)}`); });
  // Räumt ein Test erst nach der Hülle auf, ist dort nichts mehr zu schließen.
  const open = lexwareIn(shell);
  showLexwareIn(async (profile, visible, fleeting) => { const line = await open(profile, watched || visible, fleeting); return { ...line, end: (how) => Promise.race([line.end(how), over.then(() => {})]) }; });
  return {
    place: (place) => { child.send({ place }); }, click: (x, y) => { child.send({ click: { x, y } }); }, closeExtra: () => { child.send({ closeExtra: true }); },
    lock: (locked) => { shell.postMessage({ lexware: { locked } }); }, shown: () => shown, news, end: () => { child.kill(); }, quit: () => { child.send({ quit: true }); return over; },
  };
}
