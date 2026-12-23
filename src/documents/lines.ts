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
