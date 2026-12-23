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

/** Rückt einen schief eingelesenen oder schräg fotografierten Beleg gerade, damit die Spalten einer Zeile wieder auf einer Höhe liegen. Auf Fotos neigen sich die Zeilen oben oft anders als unten; deshalb hängt die Neigung von der Höhe ab. */
export function straighten(pieces: Recognized[]): Piece[] {
  const right = Math.max(0, ...pieces.map((p) => p.x2));
  // Kurze Stücke wie „7 %“ haben eine zufällige Neigung, deshalb zählen nur lange.
  const long = pieces.filter((p) => p.x2 - p.x > right * 0.15).map((p) => ({ y: p.y, slope: (p.y2 - p.y) / (p.x2 - p.x) }));
  const heights = long.map((p) => p.y);
  const spread = Math.max(...heights) - Math.min(...heights);
  // Der Median über alle Paare lässt sich von einzelnen Ausreißern nicht beirren.
  const change = long.length < 6 ? 0 : median(long.flatMap((a, i) => long.slice(i + 1).filter((b) => Math.abs(a.y - b.y) > spread / 4).map((b) => (a.slope - b.slope) / (a.y - b.y))));
  const base = median(long.map((p) => p.slope - change * p.y));
  return pieces.map((p) => ({ text: p.text, x: p.x, y: (p.y - base * p.x) / (1 + change * p.x), width: Math.hypot(p.x2 - p.x, p.y2 - p.y), height: p.height }));
}

function median(values: number[]): number {
  return [...values].sort((a, b) => a - b)[values.length >> 1] ?? 0;
}
