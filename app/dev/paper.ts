/** Ein erfundener Beleg als PDF mit zwei Seiten, damit sich die Ansicht ohne Lexware ausprobieren lässt. */
export function samplePdf(lines: string[]): Buffer {
  const page = (text: string[]) => {
    const rows = text.map(
      (line) =>
        `<${Buffer.from(line.replaceAll('€', 'EUR'), 'latin1').toString('hex')}> Tj 0 -26 Td`,
    );
    const content = `BT /F 14 Tf 60 770 Td ${rows.join(' ')} ET`;
    return `<< /Length ${content.length} >>\nstream\n${content}\nendstream`;
  };
  const leaf = (content: number) =>
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F 7 0 R >> >> /Contents ${content} 0 R >>`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    leaf(5),
    leaf(6),
    page(lines),
    page(['Seite 2', 'Vielen Dank für deinen Auftrag.']),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ];
  let pdf = '%PDF-1.4\n';
  const starts = objects.map((object, i) => {
    const start = pdf.length;
    pdf += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return start;
  });
  const table = starts.map((start) => `${String(start).padStart(10, '0')} 00000 n \n`).join('');
  return Buffer.from(
    `${pdf}xref\n0 8\n0000000000 65535 f \n${table}trailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`,
    'latin1',
  );
}
