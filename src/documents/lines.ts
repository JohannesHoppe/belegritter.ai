/** Ein Textstück mit seiner Lage auf der Seite. Der Ursprung liegt unten links. */
export interface Piece { text: string; x: number; y: number; width: number; height: number }

/** Setzt die verstreuten Textstücke eines PDFs zu Zeilen zusammen, wie man sie auf dem Papier liest. */
export function joinLines(pieces: Piece[]): string {
  const lines: Piece[][] = [];
  for (const piece of [...pieces].sort((a, b) => b.y - a.y)) {
    const line = lines.at(-1);
    if (line && Math.abs(line[0]!.y - piece.y) < Math.min(line[0]!.height, piece.height) / 2) line.push(piece);
    else lines.push([piece]);
  }
  return lines.map((line) => {
    line.sort((a, b) => a.x - b.x);
    let text = '';
    let end = line[0]!.x;
    for (const piece of line) {
      const gap = piece.x - end;
      // Große Lücken trennen Spalten, kleine Wörter, winzige gehören zum selben Wort.
      text += gap > piece.height ? '  ' : gap > piece.height * 0.15 ? ' ' : '';
      text += piece.text;
      end = piece.x + piece.width;
    }
    return text.trim();
  }).join('\n');
}

/** Ein Textstück aus einer Texterkennung: linkes und rechtes Ende der Oberkante, Ursprung unten links. */
export interface Recognized { text: string; x: number; y: number; x2: number; y2: number; height: number }

/** Dreht einen schief eingelesenen Beleg gerade, damit die Spalten einer Zeile wieder auf einer Höhe liegen. */
export function straighten(pieces: Recognized[]): Piece[] {
  const right = Math.max(0, ...pieces.map((p) => p.x2));
  // Kurze Stücke wie „7 %“ haben eine zufällige Neigung, deshalb zählen nur lange.
  const angles = pieces.filter((p) => p.x2 - p.x > right * 0.15).map((p) => Math.atan2(p.y2 - p.y, p.x2 - p.x)).sort((a, b) => a - b);
  const angle = angles[angles.length >> 1] ?? 0;
  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);
  return pieces.map((p) => ({ text: p.text, x: p.x * cos - p.y * sin, y: p.x * sin + p.y * cos, width: Math.hypot(p.x2 - p.x, p.y2 - p.y), height: p.height }));
}
