/** `node --import ./test/fixtures/alwaysInShell.ts --test …` prüft mit dem Lexware-Bereich der Anwendung statt mit Chrome, mit `BELEGRITTER_ZUSEHEN=1` in der verkleinerten Seite, die der Nutzer neben dem Belegritter sieht. */
import { inShell } from './inShell.ts';

// Nur der Prozess mit den Tests braucht eine Hülle, nicht der, der sie verteilt.
if (process.env['NODE_TEST_CONTEXT']) {
  const watched = process.env['BELEGRITTER_ZUSEHEN'] === '1', shell = await inShell(watched);
  if (watched) shell.place({ x: 700, y: 100, width: 640, height: 700 });
}
