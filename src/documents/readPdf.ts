import { AnnotationType, getDocument, OPS, VerbosityLevel } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PDFPageProxy } from 'pdfjs-dist';
import { joinLines, type Piece } from './lines.ts';
import { areaOf, layersOf } from './pageLayers.ts';
import { decoders } from './pdfDecoders.ts';
import type { PdfText } from './pdfText.ts';
import { xmlText } from './xmlText.ts';

interface Field {
  annotationType: number; rect: [number, number, number, number]; annotationFlags?: number; hidden?: boolean; password?: boolean; fieldValue?: string | string[] | null;
  checkBox?: boolean; radioButton?: boolean; exportValue?: string; buttonValue?: string; options?: { exportValue: string; displayValue: string }[];
}
/** Unsichtbar, versteckt oder nur zum Drucken: Das sieht auch der Nutzer nicht (PDF-Spezifikation, Tabelle 167). */
const hiddenFlags = 1 | 2 | 32;

const maxPages = 50;
const maxAttachments = 20;

/** Weniger Zeichen über einem Bild der ganzen Seite sind keine Rechnung, sondern „Gescannt mit …“. */
const fewCharacters = 100;

/** Der Text eines PDFs, je Seite, und seine angehängten XML-Dateien. Fremde Dateien liest nur `readPdfText`, das diese Funktion in einem eigenen Prozess ohne Rechte ausführt. */
export async function readPdf(content: Uint8Array): Promise<PdfText> {
  const document = await getDocument({
    data: content,
    verbosity: VerbosityLevel.ERRORS,
    disableFontFace: true,
    useSystemFonts: false,
    ...decoders,
  }).promise;
  // Ein halb gelesener Beleg wäre schlimmer als ein nicht gelesener.
  if (document.numPages > maxPages) throw new Error(`Das PDF hat mehr als ${maxPages} Seiten.`);

  const pages: string[] = [], scans: { at: number; page: number }[] = [];
  for (let n = 1; n <= document.numPages; n++) {
    const page = await document.getPage(n);
    const { items: found } = await page.getTextContent();
    const items = found.flatMap((item) => ('str' in item && item.str.trim() !== '' ? [{ ...item, transform: item.transform as number[] }] : []));
    // Querformat steht im PDF oft quer auf einer hohen Seite. Oben ist, wo die meisten Zeichen es sagen.
    const turns = [0, 0, 0, 0];
    for (const { str, transform: [a = 1, b = 0] } of items) turns[(Math.round(Math.atan2(b, a) / (Math.PI / 2)) + 4) % 4]! += str.length;
    const turn = items.length > 0 ? turns.indexOf(Math.max(...turns)) : page.rotate / 90, [cos, sin] = [[1, 0], [0, 1], [-1, 0], [0, -1]][turn] as [number, number];
    const upright = (x: number, y: number) => ({ x: x * cos + y * sin, y: y * cos - x * sin });
    const pieces: Piece[] = items.map(({ str, transform: [, , c = 0, d = 0, e = 0, f = 0], width, height }) => ({ text: str, ...upright(e, f), width, height: Math.hypot(c, d) || height }));
    pieces.push(...await filledIn(page, upright));
    const characters = pieces.reduce((sum, p) => sum + p.text.trim().length, 0);
    // Die leere Rückseite einer Rechnung ist kein Scan. Im Zweifel gilt eine Seite als beschrieben.
    if (characters === 0 && !await draws(page)) continue;
    if (characters < fewCharacters && (characters === 0 || await isPicture(page))) scans.push({ at: pages.length, page: n });
    pages.push(joinLines(pieces));
  }
  if (pages.length === 0) pages.push('');

  // Eine ZUGFeRD-Rechnung trägt ihre Daten als angehängte XML-Datei. Andere Anhänge bleiben zu.
  const attachments: string[] = [];
  const xml = [...(await document.getAttachments() ?? [])].filter(([, a]) => /\.xml$/i.test(a.filename));
  if (xml.length > maxAttachments) throw new Error('Das PDF hat zu viele Anhänge.');
  for (const [id] of xml) {
    const file = await document.getAttachmentContent(id);
    if (file) attachments.push(xmlText(file));
  }
  return { pages, scans, attachments };
}

/** Ob ein einziges Bild fast die ganze Seite bedeckt. */
async function isPicture(page: PDFPageProxy): Promise<boolean> {
  const [x0, y0, x1, y1] = page.view as [number, number, number, number];
  return layersOf(await page.getOperatorList()).layers.some((layer) => areaOf(layer) > 0.7 * (x1 - x0) * (y1 - y0));
}

/** Was jemand in die Felder eines Formulars eingetragen hat, an der Stelle des Felds. Im Text der Seite stehen nur die Beschriftungen. */
async function filledIn(page: PDFPageProxy, upright: (x: number, y: number) => { x: number; y: number }): Promise<Piece[]> {
  const fields = await page.getAnnotations() as Field[];
  return fields.flatMap((f): Piece[] => {
    if (f.annotationType !== AnnotationType.WIDGET || f.password || f.hidden || (f.annotationFlags ?? 0) & hiddenFlags) return [];
    const [a, b] = [upright(f.rect[0], f.rect[1]), upright(f.rect[2], f.rect[3])], x = Math.min(a.x, b.x) + 2, bottom = Math.min(a.y, b.y), room = Math.abs(a.y - b.y);
    const named = (value: string) => f.options?.find((o) => o.exportValue === value)?.displayValue ?? value;
    const text = f.checkBox || f.radioButton ? (f.fieldValue && f.fieldValue !== 'Off' && f.fieldValue === (f.exportValue ?? f.buttonValue) ? 'x' : '') : [f.fieldValue ?? ''].flat().map((v) => named(String(v))).join(', ');
    const lines = text.split(/\r\n?|\n/), size = Math.min(10, room * 0.8);
    return lines.flatMap((line, i) => (line.trim() === '' ? [] : [{ text: line.trim(), x, y: lines.length === 1 ? bottom + (room - size) / 2 : bottom + room - (i + 1) * size * 1.2, width: line.length * size * 0.5, height: size }]));
  });
}

/** Ob auf der Seite irgendetwas zu sehen sein könnte: Bild, Schrift, Linie oder Fläche. Ein bloßer Ausschnitt und Leerzeichen zählen nicht. */
async function draws(page: PDFPageProxy): Promise<boolean> {
  const { fnArray, argsArray } = await page.getOperatorList();
  const visible = Object.entries(OPS).filter(([name]) => /paint|fill|stroke|show/i.test(name) && !/^set|^endMarked/.test(name)).map(([, code]) => code);
  const onlySpaces = (glyphs: unknown) => Array.isArray(glyphs) && glyphs.every((g: unknown) => typeof g === 'number' || (typeof g === 'object' && g !== null && 'unicode' in g && /^\s+$/.test(String(g.unicode))));
  return fnArray.some((fn, i) => (fn === OPS.constructPath ? argsArray[i]?.[0] !== OPS.endPath
    : fn === OPS.showText ? !onlySpaces(argsArray[i]?.[0])
    : visible.includes(fn)));
}
