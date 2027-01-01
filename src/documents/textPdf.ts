import { pdfOf } from './imagePdf.ts';

/** Was WinAnsi außerhalb von Latin-1 kennt, so weit es in deutschen Texten vorkommt. */
const special: Record<string, number> = { '€': 0x80, '‚': 0x82, '„': 0x84, '…': 0x85, 'Š': 0x8a, 'Œ': 0x8c, 'Ž': 0x8e, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, 'š': 0x9a, 'œ': 0x9c, 'ž': 0x9e, 'Ÿ': 0x9f };

/** Ein Zeichen, das die eingebaute Schrift nicht kennt, verliert seinen Akzent. Hilft auch das nicht, steht ein Fragezeichen da. */
function encode(line: string): string {
  return [...line.normalize('NFC')].map((c) => {
    if (c === '\u00a0' || c === '\u202f') return ' ';
    if (/[\\()]/.test(c)) return `\\${c}`;
    if (special[c]) return `\\${special[c].toString(8)}`;
    if (c >= ' ' && c <= '\u00ff') return c;
    const plain = c.normalize('NFD')[0]!;
    return plain >= ' ' && plain <= '~' ? plain : '?';
  }).join('');
}

/** Rund so viele Zeichen passen bei dieser Schrift auf eine Zeile. */
const width = 78;
const wrap = (line: string): string[] => line.length <= width ? [line] : line.split(' ').reduce<string[]>((rows, word) => {
  const last = rows.at(-1);
  return last !== undefined && last.length + word.length < width ? [...rows.slice(0, -1), `${last} ${word}`] : [...rows, word];
}, []);

/** Ein einseitiges PDF aus Textzeilen, ohne fremde Hilfe. */
export function textPdf(text: string[]): Uint8Array<ArrayBuffer> {
  const shown = text.flatMap(wrap).map((l) => `(${encode(l)}) Tj T*`).join('\n');
  const stream = `BT /F1 12 Tf 18 TL 60 780 Td\n${shown}\nET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 5 0 R /Resources << /Font << /F1 4 0 R >> >> >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`,
  ];
  return pdfOf(objects.map((o) => [o]));
}
