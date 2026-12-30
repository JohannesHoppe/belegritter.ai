/** Klopft am Handy an, wenn eine Frage liegen bleibt. */
export interface KnockTools {
  /** Alle Fragen, die gerade auf den Nutzer warten. `where` wechselt mit dem Übungsbetrieb. */
  open: () => { where: string; ids: string[] };
  /** `false`: Es kam nicht an und soll noch einmal versucht werden. */
  notify: (message: string) => Promise<boolean>;
  now?: () => number; waitMs?: number;
}

export class Knock {
  readonly #tools: KnockTools;
  #where: string | undefined; #since = new Map<string, number>(); #told = new Set<string>(); #busy = false;

  constructor(tools: KnockTools) { this.#tools = tools; }

  /** Regelmäßig aufrufen. Wer am Rechner sitzt, antwortet meist gleich; dann bleibt das Handy still. */
  async tick(): Promise<void> {
    if (this.#busy) return;
    const { where, ids } = this.#tools.open(), now = this.#tools.now?.() ?? Date.now();
    // Was beim Start schon offen war, kennt der Nutzer.
    if (where !== this.#where) { this.#where = where; this.#since = new Map(); this.#told = new Set(ids); return; }
    this.#told = new Set([...this.#told].filter((id) => ids.includes(id)));
    this.#since = new Map(ids.filter((id) => !this.#told.has(id)).map((id) => [id, this.#since.get(id) ?? now]));
    if (![...this.#since.values()].some((since) => now - since >= (this.#tools.waitMs ?? 2 * 60_000))) return;
    this.#busy = true;
    try {
      if (!await this.#tools.notify(ids.length === 1 ? 'Ich habe eine Frage an dich.' : `Ich habe ${ids.length} Fragen an dich.`)) return;
      // Alle auf einmal gemeldet, auch die jüngsten.
      for (const id of ids) this.#told.add(id);
    } finally { this.#busy = false; }
  }
}
