/** Läuft als eigener Prozess ohne Rechte, siehe pdfText.ts. Liest ein PDF von der Standardeingabe und schreibt seinen Text und seine angehängten XML-Dateien als JSON. */
import { buffer } from 'node:stream/consumers';
import { getDocument, OPS, VerbosityLevel } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PDFPageProxy } from 'pdfjs-dist';
import { joinLines, type Piece } from './lines.ts';
import { xmlText } from './xmlText.ts';

const maxPages = 50;
const maxAttachments = 20;

const document = await getDocument({
  data: new Uint8Array(await buffer(process.stdin)),
  verbosity: VerbosityLevel.ERRORS,
  disableFontFace: true,
  useSystemFonts: false,
  useWasm: false,
}).promise;
// Ein halb gelesener Beleg wäre schlimmer als ein nicht gelesener.
if (document.numPages > maxPages) throw new Error(`Das PDF hat mehr als ${maxPages} Seiten.`);

const pages: string[] = [];
for (let n = 1; n <= document.numPages; n++) {
  const page = await document.getPage(n);
  const content = await page.getTextContent();
  const pieces: Piece[] = [];
  for (const item of content.items) {
    if (!('str' in item) || item.str.trim() === '') continue;
    pieces.push({ text: item.str, x: item.transform[4], y: item.transform[5], width: item.width, height: Math.abs(item.transform[3]) || item.height });
  }
  // Die leere Rückseite einer Rechnung ist kein Scan. Im Zweifel gilt eine Seite als beschrieben.
  if (pieces.length > 0 || await draws(page)) pages.push(joinLines(pieces));
}
if (pages.length === 0) pages.push('');

// Eine ZUGFeRD-Rechnung trägt ihre Daten als angehängte XML-Datei. Andere Anhänge bleiben zu.
const attachments: string[] = [];
const xml = [...(await document.getAttachments() ?? [])].filter(([, a]) => /\.xml$/i.test(a.filename));
if (xml.length > maxAttachments) throw new Error('Das PDF hat zu viele Anhänge.');
for (const [id] of xml) {
  const content = await document.getAttachmentContent(id);
  if (content) attachments.push(xmlText(content));
}
process.stdout.write(JSON.stringify({ pages, attachments }));

/** Ob auf der Seite irgendetwas zu sehen sein könnte: Bild, Schrift, Linie oder Fläche. Ein bloßer Ausschnitt und Leerzeichen zählen nicht. */
async function draws(page: PDFPageProxy): Promise<boolean> {
  const { fnArray, argsArray } = await page.getOperatorList();
  const visible = Object.entries(OPS).filter(([name]) => /paint|fill|stroke|show/i.test(name) && !/^set|^endMarked/.test(name)).map(([, code]) => code);
  const onlySpaces = (glyphs: unknown) => Array.isArray(glyphs) && glyphs.every((g: unknown) => typeof g === 'number' || (typeof g === 'object' && g !== null && 'unicode' in g && /^\s+$/.test(String(g.unicode))));
  return fnArray.some((fn, i) => (fn === OPS.constructPath ? argsArray[i]?.[0] !== OPS.endPath
    : fn === OPS.showText ? !onlySpaces(argsArray[i]?.[0])
    : visible.includes(fn)));
}
