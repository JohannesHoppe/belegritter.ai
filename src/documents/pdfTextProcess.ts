/** Läuft als eigener Prozess ohne Rechte, siehe pdfText.ts. Liest ein PDF von der Standardeingabe und schreibt seinen Text und seine angehängten XML-Dateien als JSON. */
import { buffer } from 'node:stream/consumers';
import { getDocument, VerbosityLevel } from 'pdfjs-dist/legacy/build/pdf.mjs';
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
  const content = await (await document.getPage(n)).getTextContent();
  const pieces: Piece[] = [];
  for (const item of content.items) {
    if (!('str' in item) || item.str.trim() === '') continue;
    pieces.push({ text: item.str, x: item.transform[4], y: item.transform[5], width: item.width, height: Math.abs(item.transform[3]) || item.height });
  }
  pages.push(joinLines(pieces));
}

// Eine ZUGFeRD-Rechnung trägt ihre Daten als angehängte XML-Datei. Andere Anhänge bleiben zu.
const attachments: string[] = [];
const xml = [...(await document.getAttachments() ?? [])].filter(([, a]) => /\.xml$/i.test(a.filename));
if (xml.length > maxAttachments) throw new Error('Das PDF hat zu viele Anhänge.');
for (const [id] of xml) {
  const content = await document.getAttachmentContent(id);
  if (content) attachments.push(xmlText(content));
}
process.stdout.write(JSON.stringify({ pages, attachments }));
