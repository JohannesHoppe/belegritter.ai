/** Wie lange bis zum nächsten Versuch: jedes Mal doppelt so lange, höchstens `most`, mit etwas Zufall. Sonst fragten nach einer Störung alle Handys im selben Augenblick beim Vermittler an. */
export class Backoff {
  private now: number;

  constructor(
    private readonly first: number,
    private readonly most: number,
  ) {
    this.now = first;
  }

  next(): number {
    const wait = this.now * (0.75 + Math.random() / 2);
    this.now = Math.min(this.now * 2, this.most);
    return wait;
  }

  reset(): void {
    this.now = this.first;
  }
}

/** Hielt eine Verbindung so lange, zählt der nächste Abbruch als der erste. Kurz genug, dass jemand im Zug nach jedem Funkloch schnell wieder verbunden ist, und viel länger als eine Leitung, die nur aufgeht und gleich stumm ist. */
export const steadyMs = 15_000;
