/**
 * Prüft Texte: verbotene Trennzeichen, unsichtbare Zeichen, umschriebene Umlaute und feste Zeilenumbrüche im Fließtext.
 * Aufruf: node scripts/checkTexts.ts
 */
import { isException, projectFiles, readText, report, type Finding } from './files.ts';

const skipped = /(^|\/)(package-lock\.json|LICENSE[^/]*)$|^testdaten\/fremd\/|^test\/fixtures\//;
/** Was Menschen lesen: Doku, Oberfläche und Landingpage. In `src/` sind dieselben Zeichen zum Lesen fremder Belege nötig. */
const prose = /\.(md|html)$|^(app|landing)\/.*\.(ts|js|mjs|css|scss)$/;

const separators = /·|&middot;|&#183;|—|&mdash;|&#8212;/;
/** Zeichen, die niemand sieht. Damit lässt sich Code anders aussehen lassen, als er ausgeführt wird. */
const invisible = /[\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/;
const spelledOut = /(?<![\p{L}\d./_-])(fuer|dafuer|ueber|koennen|muessen|moeglich|zurueck|naechste[nrs]?|waehrend|pruefen|aendern|loeschen|groesse[nr]?|schliessen|ausserdem)(?![\p{L}\d/_-]|\.\p{L})/iu;

/** Beginnt etwas Neues, das kein fortgesetzter Absatz ist? */
const newBlock = /^\s*([-*+] |\d+[.)] |#|\||>|<|```|~~~|\[[^\]]+\]:|!\[|(-{3,}|\*{3,}|={3,})\s*$)/;
/** Danach steht nie die Fortsetzung eines Absatzes. */
const closed = /^\s*(#|\||<|\[[^\]]+\]:|(-{3,}|\*{3,})\s*$)|( {2}|\\|<br>)$|^\s*$/;

export function checkText(path: string, text: string): Finding[] {
  const findings: Finding[] = [];
  const isProse = prose.test(path), isMarkdown = path.endsWith('.md');
  const lines = text.split(/\r?\n/);
  let fence = '';
  lines.forEach((line, i) => {
    const add = (message: string) => { if (!isException(line)) findings.push({ path, line: i + 1, message }); };
    if (invisible.test(line)) add('unsichtbares Zeichen');
    const mark = isMarkdown ? /^\s*(```|~~~)/.exec(line)?.[1] : undefined;
    if (mark && (fence === '' || fence === mark)) { fence = fence === '' ? mark : ''; return; }
    if (!isProse || fence !== '') return;
    const plain = isMarkdown ? line.replace(/`[^`]*`/g, '') : line;
    if (separators.test(plain)) add('Mittelpunkt oder Geviertstrich: mit Komma, Doppelpunkt oder Klammer trennen');
    const word = spelledOut.exec(plain)?.[1];
    if (word) add(`„${word}“ mit echtem Umlaut oder ß schreiben`);
    const before = lines[i - 1];
    if (isMarkdown && before !== undefined && line.trim() !== '' && !newBlock.test(line) && !closed.test(before) && !/^\s*(```|~~~)/.test(before)) add('fester Zeilenumbruch im Fließtext: ein Absatz ist eine Zeile');
  });
  return findings;
}

if (import.meta.main) {
  const files = projectFiles().filter((path) => !skipped.test(path));
  report('Texte', files.flatMap((path) => checkText(path, readText(path) ?? '')), files.length);
}
