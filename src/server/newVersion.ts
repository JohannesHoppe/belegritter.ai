/** Die veröffentlichten Versionen, die neueste zuerst. Der Abruf verrät GitHub nur die IP-Adresse. */
const releases = 'https://api.github.com/repos/JohannesHoppe/belegritter.ai/releases?per_page=30';
const daily = 24 * 60 * 60_000, soon = 60 * 60_000;

export interface Newer { version: string; /** Darunter ist ein Sicherheitsupdate. */ urgent: boolean }
type Numbers = [number, number, number];

const numbersOf = (version: string): Numbers | undefined => {
  const found = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version);
  return found ? [Number(found[1]), Number(found[2]), Number(found[3])] : undefined;
};
const compare = (a: Numbers, b: Numbers) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/** Was seit der laufenden Version dazukam. Eine Version zählt erst, wenn es sie auch für den Mac gibt, denn erst dann führt der Link zum Herunterladen zu ihr. Dringend ist es auch, wenn das Sicherheitsupdate übersprungen wurde. */
export function newerThan(current: string, listed: unknown): Newer | undefined {
  const own = numbersOf(current);
  if (!own || !Array.isArray(listed)) throw new Error('Die Liste der Versionen ist nicht lesbar.');
  const newer = (listed as { tag_name?: unknown; body?: unknown; draft?: unknown; prerelease?: unknown; assets?: { name?: unknown }[] }[]).flatMap((r) => {
    const numbers = typeof r.tag_name === 'string' ? numbersOf(r.tag_name) : undefined;
    if (!numbers || r.draft || r.prerelease || !r.assets?.some((a) => a.name === 'Belegritter.dmg') || compare(numbers, own) <= 0) return [];
    return [{ numbers, urgent: typeof r.body === 'string' && /Sicherheitsupdate/i.test(r.body) }];
  }).sort((a, b) => compare(b.numbers, a.numbers));
  return newer[0] && { version: newer[0].numbers.join('.'), urgent: newer.some((n) => n.urgent) };
}

/** Sieht beim Start und dann einmal am Tag nach, ob es eine neue Version gibt. Geladen und installiert wird nichts von selbst. */
export class NewVersion {
  readonly #current: string;
  readonly #changed: () => void;
  readonly #fetch: typeof fetch;
  readonly #now: () => number;
  #next = 0;
  #timer: NodeJS.Timeout | undefined;
  found: Newer | undefined;

  constructor({ current, changed, fetch: get = fetch, now = Date.now }: { current: string; changed: () => void; fetch?: typeof fetch; now?: () => number }) {
    this.#current = current; this.#changed = changed; this.#fetch = get; this.#now = now;
  }

  /** Jede Minute, damit er nach dem Ruhezustand des Rechners nicht noch einen Tag wartet. */
  start(): void { void this.look(); this.#timer = setInterval(() => { void this.look(); }, 60_000); }
  stop(): void { clearInterval(this.#timer); }

  async look(): Promise<void> {
    // Ohne Versionsnummer ist es eine Fassung zum Entwickeln oder eine Probe.
    if (this.#current === '0.0.0' || this.#now() < this.#next) return;
    this.#next = this.#now() + soon;
    try {
      const answer = await this.#fetch(releases, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Belegritter' }, signal: AbortSignal.timeout(10_000) });
      if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
      const found = newerThan(this.#current, await answer.json());
      this.#next = this.#now() + daily;
      if (found?.version === this.found?.version && found?.urgent === this.found?.urgent) return;
      this.found = found;
      this.#changed();
    } catch (error) {
      // Ohne Internet hilft dem Nutzer keine Meldung. In einer Stunde sieht er wieder nach.
      console.error(`Ob es eine neue Version gibt, ließ sich nicht nachsehen: ${(error as Error).message}`);
    }
  }
}
