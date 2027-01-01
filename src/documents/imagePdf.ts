/** Setzt eine PDF-Datei aus ihren nummerierten Objekten zusammen. Jedes besteht aus Text und Bytes. */
export function pdfOf(objects: (string | Uint8Array)[][]): Uint8Array<ArrayBuffer> {
  const parts: Uint8Array[] = [];
  let length = 0;
  const add = (part: string | Uint8Array) => { const bytes = typeof part === 'string' ? Buffer.from(part, 'latin1') : part; parts.push(bytes); length += bytes.length; };
  add('%PDF-1.4\n');
  const offsets = objects.map((object, i) => { const offset = length; add(`${i + 1} 0 obj\n`); object.forEach(add); add('\nendobj\n'); return offset; });
  const table = length;
  add(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`);
  return new Uint8Array(Buffer.concat(parts));
}

/** Ein einseitiges PDF um ein Bild, dessen Daten schon in einer Form vorliegen, die PDFs kennen. `entries` beschreibt sie. */
export function imagePdf({ width, height, rotation = 0, entries, data }: { width: number; height: number; rotation?: number; entries: string; data: Uint8Array }): Uint8Array {
  const content = `${width} 0 0 ${height} 0 0 cm /Foto Do`;
  const objects: (string | Uint8Array)[][] = [
    ['<< /Type /Catalog /Pages 2 0 R >>'],
    ['<< /Type /Pages /Kids [3 0 R] /Count 1 >>'],
    [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Rotate ${rotation} /Contents 4 0 R /Resources << /XObject << /Foto 5 0 R >> >> >>`],
    [`<< /Length ${content.length} >>\nstream\n${content}\nendstream`],
    [`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} ${entries} /Length ${data.length} >>\nstream\n`, data, '\nendstream'],
  ];
  return pdfOf(objects);
}
