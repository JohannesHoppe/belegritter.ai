import { DestroyRef, DOCUMENT, Injectable, InjectionToken, inject, signal } from '@angular/core';
import { Outdated, PhoneLine, away, newPair, readCode } from '../../../../src/remote/phone';
import { Backoff, steadyMs } from '../shared/backoff';
import { PhoneStore } from './phone-store';

/** Öffnet die Leitung zum Rechner; Tests setzen hier eine Attrappe ein. */
export const OPEN_LINE = new InjectionToken<typeof PhoneLine.open>('OPEN_LINE', {
  providedIn: 'root',
  factory: () => (tools) => PhoneLine.open(tools),
});

/** Lädt die Seite unter einer anderen Adresse neu; Tests setzen hier eine Attrappe ein. */
export const LOAD_PAGE = new InjectionToken<(address: string) => void>('LOAD_PAGE', {
  providedIn: 'root',
  factory: () => {
    const { defaultView, location } = inject(DOCUMENT);
    return (address) => {
      defaultView?.history.replaceState(null, '', address);
      location.reload();
    };
  },
});

type Code = NonNullable<ReturnType<typeof readCode>>;

interface Move {
  code: string;
  /** Die Seite, von der aus der Nutzer die Anleitung geöffnet hat. */
  before: string;
  at: number;
}
/** Der Rechner nimmt den Code eine halbe Stunde lang an. Eine Seite, die länger offen lag, zeigt die Anleitung nicht mehr. */
const freshMs = 25 * 60_000;

/** Was der Browser zu seinem Speicher meldet, ist englisch und hilft niemandem. */
const notKept = (error: unknown): never => {
  throw new Error('Das Handy konnte nicht gekoppelt werden. Versuch es bitte noch einmal.', {
    cause: error,
  });
};

const nameOf = (agent: string) =>
  /iPad/.test(agent)
    ? 'iPad'
    : /iPhone/.test(agent)
      ? 'iPhone'
      : (/Android[^;)]*; ([^;)]+?)(?: Build|\)|;)/.exec(agent)?.[1] ?? 'Handy').replace(
          /^K$/,
          'Android-Handy',
        );

/** Hält auf dem Handy die Verbindung zum Rechner. Reißt sie ab, baut die nächste Anfrage sie neu auf. */
@Injectable({ providedIn: 'root' })
export class PhoneLink {
  private readonly document = inject(DOCUMENT);
  private readonly store = inject(PhoneStore);
  private readonly openLine = inject(OPEN_LINE);
  private readonly load = inject(LOAD_PAGE);
  private current: Promise<PhoneLine> | undefined;
  private looking = false;

  /** Das iPhone trennt seinen Browser von der App auf dem Startbildschirm: Sie koppelt sich eigens, und den QR-Code öffnet die Kamera immer im Browser. Die App startet mit der Adresse, die beim Ablegen im Browser stand, und bringt so einen Code mit, mit dem sie dessen Kopplung übernimmt. Nur Apples Geräte kennen `standalone`. */
  readonly iPhone = (
    { true: 'app', false: 'browser' } as Partial<Record<string, 'app' | 'browser'>>
  )[String((this.document.defaultView?.navigator as { standalone?: boolean }).standalone)];

  /** `new`: Dieses Handy ist noch mit keinem Rechner gekoppelt. */
  readonly state = signal<
    'connecting' | 'new' | 'confirm' | 'compare' | 'open' | 'away' | 'outdated'
  >('connecting');
  readonly message = signal('');
  /** Zeigt, wie der Belegritter auf den Startbildschirm kommt. */
  readonly installing = signal(false);
  /** Die Zahl, die auch der Rechner zeigt, solange er auf die Bestätigung wartet. */
  readonly number = signal('');
  /** Der gelesene QR-Code, bis der Nutzer zustimmt. `replaces`: Dieses Handy gehört schon zu einem anderen Rechner. */
  readonly offer = signal<{ code: Code; replaces: boolean } | undefined>(undefined);

  /** Bis zum nächsten Versuch, solange der Rechner nicht antwortet. */
  private readonly backoff = new Backoff(800, 30_000);
  private next: ReturnType<typeof setTimeout> | undefined;
  private openedAt = 0;

  constructor() {
    // Ist die Seite beim Scannen schon offen, ändert der Browser nur den Teil hinter dem #. Neu geladen läuft alles wie beim ersten Öffnen, und der Router schreibt das Geheimnis nicht zurück in die Adresse.
    const view = this.document.defaultView;
    if (!this.iPhone)
      this.document.querySelector('link[rel=manifest]')?.setAttribute('href', 'app.webmanifest');
    const scanned = () => {
      if (readCode(this.document.location.hash)) this.document.location.reload();
    };
    view?.addEventListener('hashchange', scanned);
    // Solange der Nutzer den Belegritter vor sich hat, braucht er keine Benachrichtigung.
    const seen = () => {
      void this.current?.then((line) => this.visible(line)).catch(() => undefined);
      void this.lookAgain();
    };
    this.document.addEventListener('visibilitychange', seen);
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.next);
      view?.removeEventListener('hashchange', scanned);
      this.document.removeEventListener('visibilitychange', seen);
    });
  }

  /** Beim Öffnen der Seite. Steht ein QR-Code in der Adresse, fragt er erst: Den Link könnte auch ein Fremder geschickt haben, dann läge alles, was hier jemand eingibt, auf dessen Rechner. */
  async begin(): Promise<void> {
    const { location, defaultView } = this.document;
    const code = readCode(location.hash);
    if (code?.moving && this.iPhone !== 'app') {
      if (!this.ownMove()) return this.load(this.leaveMove());
      try {
        await this.line();
        this.installing.set(true);
      } catch (error) {
        await this.failed(error);
      }
      return;
    }
    // Das Geheimnis soll weder im Verlauf noch in einem Lesezeichen stehen bleiben.
    if (code) defaultView?.history.replaceState(null, '', location.pathname);
    try {
      if (code && !code.moving) await this.ask(code);
      // Der Code vom Umzug kommt bei jedem Öffnen der App wieder mit, gebraucht wird er nur beim ersten Mal.
      else if (await this.store.read()) await this.line();
      // Nur dem Symbol, das der Nutzer selbst abgelegt hat, glaubt er ohne Nachfrage. Einen Link könnte auch ein Fremder schicken.
      else if (code) await this.pair(code);
      else this.state.set('new');
    } catch (error) {
      await this.failed(error);
    }
  }

  private retry(): void {
    if (this.openedAt && Date.now() - this.openedAt >= steadyMs) this.backoff.reset();
    this.openedAt = 0;
    clearTimeout(this.next);
    this.next = setTimeout(() => void this.lookAgain(), this.backoff.next());
  }

  /** Antwortet der Rechner nicht, probiert er es weiter, solange die Seite zu sehen ist. Der Nutzer schaltet nur den Rechner ein. */
  private async lookAgain(): Promise<void> {
    if (this.looking || this.state() !== 'away' || this.document.visibilityState !== 'visible')
      return;
    this.looking = true;
    try {
      await this.line();
      // Blieb der Rechner beim Neuladen stumm, steht die Anleitung für den Startbildschirm noch aus.
      if (this.ownMove()) this.installing.set(true);
    } catch (error) {
      if (error instanceof Outdated) await this.failed(error);
      else this.retry();
    } finally {
      this.looking = false;
    }
  }

  /** Die Leitung schien offen, aber es kam keine Antwort. */
  async lose(): Promise<void> {
    if (this.state() !== 'open') return;
    const dead = this.current;
    this.message.set(away);
    this.state.set('away');
    await dead?.then((line) => line.close()).catch(() => undefined);
    this.current = undefined;
    this.retry();
  }

  private async ask(code: Code): Promise<void> {
    const paired = await this.store.read();
    this.offer.set({ code, replaces: !!paired && paired.computer.shared !== code.shared });
    this.state.set('confirm');
  }

  /** Holt den Code für die App auf dem Startbildschirm und lädt die Seite mit ihm neu: Beim Ablegen nimmt das iPhone die Adresse mit, mit der die Seite geladen wurde. */
  async install(): Promise<void> {
    const answer = await (await this.line()).request('/api/move', { method: 'POST' });
    if (!answer.ok) throw new Error('Das hat nicht geklappt. Versuch es bitte noch einmal.');
    const { code } = (await answer.json()) as { code: string };
    const { baseURI, location, defaultView } = this.document;
    const move: Move = { code: `#${code}`, before: location.pathname, at: Date.now() };
    defaultView?.sessionStorage.setItem('umzug', JSON.stringify(move));
    this.load(`${new URL(baseURI).pathname}#${code}`);
  }

  /** Der Nutzer macht im Browser weiter. */
  later(): void {
    this.load(this.leaveMove());
  }

  /** Der Umzug, den dieser Browser selbst begonnen hat. Den Link in der Adresse könnte auch ein Fremder geschickt haben. */
  private ownMove(): boolean {
    const kept = this.document.defaultView?.sessionStorage.getItem('umzug');
    if (!kept) return false;
    const { code, at } = JSON.parse(kept) as Move;
    return code === this.document.location.hash && Date.now() - at < freshMs;
  }

  /** Vergisst den Umzug und nennt die Seite, auf der er begann. */
  private leaveMove(): string {
    const { defaultView, location } = this.document;
    const kept = defaultView?.sessionStorage.getItem('umzug');
    defaultView?.sessionStorage.removeItem('umzug');
    return kept ? (JSON.parse(kept) as Move).before : location.pathname;
  }

  private async visible(line: PhoneLine): Promise<void> {
    const shown = this.document.visibilityState === 'visible';
    const body = new TextEncoder().encode(String(shown));
    const told = line.request('/api/visible', { method: 'POST', body });
    // Im Hintergrund kann die Leitung gestorben sein, ohne dass der Browser es merkt.
    if (shown) await line.check(told);
    else await told;
  }

  /** Der Nutzer hat zugestimmt. */
  async accept(): Promise<void> {
    const offer = this.offer();
    this.message.set('');
    this.offer.set(undefined);
    try {
      if (offer) {
        await this.pair(offer.code);
        // Die Kopplung steht. Scheitert die Anleitung, fehlt nur sie.
        if (this.iPhone === 'browser') await this.install().catch(() => undefined);
      }
    } catch (error) {
      // Der neue Rechner hat nicht bestätigt. Eine frühere Kopplung gilt dann weiter.
      if (offer?.replaces) await this.begin();
      else await this.failed(error);
    }
  }

  /** Es bleibt, wie es war. */
  async decline(): Promise<void> {
    this.offer.set(undefined);
    this.message.set('');
    this.state.set('connecting');
    await this.begin();
  }

  private async failed(error: unknown): Promise<void> {
    // Eine DOMException kommt vom Browser und nicht von uns.
    this.message.set(
      error instanceof Error && !(error instanceof DOMException) ? error.message : '',
    );
    if (error instanceof Outdated) this.state.set('outdated');
    else this.state.set((await this.store.read().catch(() => undefined)) ? 'away' : 'new');
    if (this.state() === 'away') this.retry();
  }

  /** Die offene Leitung oder eine neue. */
  line(): Promise<PhoneLine> {
    this.current ??= this.store
      .read()
      .then((paired) => {
        if (!paired) throw new Error('Kopple dein Handy bitte zuerst am Rechner.');
        return this.open(paired);
      })
      .catch((error: unknown) => {
        this.current = undefined;
        throw error;
      });
    return this.current;
  }

  private async pair({ secret, moving, ...computer }: Code): Promise<void> {
    this.state.set('connecting');
    const own = await newPair();
    await this.store.tryOut(own).catch(notKept);
    const line = await this.open({ computer, own }, { secret, ...(moving ? { moving } : {}) });
    this.current = Promise.resolve(line);
    await this.store.write({ computer, own }).catch((error: unknown) => {
      line.close();
      notKept(error);
    });
    // Sonst räumt mancher Browser den Schlüssel weg, wenn der Platz knapp wird.
    await this.document.defaultView?.navigator.storage?.persist?.().catch(() => false);
  }

  private async open(
    paired: {
      computer: { room: string; shared: string };
      own: Awaited<ReturnType<typeof newPair>>;
    },
    code: { secret?: string; moving?: true } = {},
  ): Promise<PhoneLine> {
    const { documentElement, defaultView } = this.document;
    // Eine fremde Seite könnte den Belegritter einbetten und zu Klicks verleiten.
    if (defaultView?.top !== defaultView?.self)
      throw new Error('Öffne den Belegritter bitte direkt, nicht in einer anderen Seite.');
    const line = await this.openLine({
      relay: documentElement.dataset['handy'] ?? '',
      ...paired,
      ...code,
      name: nameOf(defaultView?.navigator.userAgent ?? ''),
      compare: (number) => {
        this.number.set(number.replace(/^(...)/, '$1 '));
        this.state.set('compare');
      },
      ended: () => {
        this.current = undefined;
      },
    });
    this.message.set('');
    this.state.set('open');
    this.openedAt = Date.now();
    return line;
  }
}
