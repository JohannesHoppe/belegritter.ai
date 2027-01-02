export interface Task { name: string; file: string; filter: string[]; browser: boolean }

/** Der `part`. von `of` Teilen, etwa für mehrere Rechner auf GitHub. Jeder Rechner rechnet die Aufteilung selbst aus und kommt auf dieselbe, deshalb zählen nur Angaben aus dem Repo. Mit und ohne Browser getrennt, denn sie laufen nebeneinander. */
export function share(tasks: Task[], seconds: Record<string, number>, part: number, of: number): Task[] {
  if (!(Number.isInteger(part) && Number.isInteger(of) && part >= 1 && part <= of)) throw new Error('So nicht: Aufteilen geht mit --teil 1/3, --teil 2/3 und --teil 3/3.');
  // Was neu ist, steht noch in keiner Liste.
  const long = (task: Task) => seconds[task.name] ?? 5, mine: Task[] = [];
  for (const browser of [true, false]) {
    const full = Array.from({ length: of }, () => 0);
    const sorted = tasks.filter((t) => t.browser === browser).sort((a, b) => long(b) - long(a) || (a.name < b.name ? -1 : 1));
    for (const task of sorted) {
      const least = full.indexOf(Math.min(...full));
      full[least]! += long(task);
      if (least === part - 1) mine.push(task);
    }
  }
  return mine;
}
