/** Liest die Zeichenliste aus der Beilage des Modells. Bewusst kein YAML-Paket und keine Auswertung: Jede Zeile ist genau ein Zeichen. */
export function readCharacters(yml: string): string[] {
  const start = yml.indexOf('\n  character_dict:\n');
  if (start < 0) throw new Error('Die Zeichenliste fehlt.');
  const list: string[] = [];
  for (const line of yml.slice(start + '\n  character_dict:\n'.length).split('\n')) {
    if (!line.startsWith('  - ')) break;
    const value = line.slice(4);
    const quoted = /^'(.*)'$/s.exec(value);
    list.push(quoted ? quoted[1]!.replaceAll("''", "'") : value);
  }
  return list;
}

/** Je Bildspalte nennt das Modell das wahrscheinlichste Zeichen. Wiederholungen und Leerstellen (0) fallen weg. */
export function decodeLine(scores: Float32Array, steps: number, classes: number, characters: string[]): { text: string; confidence: number } {
  let text = '';
  let total = 0;
  let count = 0;
  let previous = 0;
  for (let step = 0; step < steps; step++) {
    let best = 0;
    for (let c = 1; c < classes; c++) if (scores[step * classes + c]! > scores[step * classes + best]!) best = c;
    if (best !== 0 && best !== previous) {
      // Nach der Liste folgt als letztes Zeichen das Leerzeichen.
      text += characters[best - 1] ?? ' ';
      total += scores[step * classes + best]!;
      count++;
    }
    previous = best;
  }
  return { text, confidence: count > 0 ? total / count : 0 };
}
