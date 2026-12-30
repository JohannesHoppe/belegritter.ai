import { DestroyRef, DOCUMENT, Injectable, InjectionToken, inject, signal } from '@angular/core';
import { Outdated, PhoneLine, away, newPair, readCode } from '../../../../src/remote/phone';
import { PhoneStore } from './phone-store';

/** Öffnet die Leitung zum Rechner; Tests setzen hier eine Attrappe ein. */
export const OPEN_LINE = new InjectionToken<typeof PhoneLine.open>('OPEN_LINE', {
  providedIn: 'root',
  factory: () => (tools) => PhoneLine.open(tools),
});

type Code = NonNullable<ReturnType<typeof readCode>>;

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
  private current: Promise<PhoneLine> | undefined;
  private looking = false;

  /** Das iPhone trennt seinen Browser von der App auf dem Startbildschirm: Sie koppelt sich eigens, und den QR-Code öffnet die Kamera immer im Browser. Von dort kommt er über die Zwischenablage herüber. Nur Apples Geräte kennen `standalone`. */
  readonly iPhone = (
    { true: 'app', false: 'browser' } as Partial<Record<string, 'app' | 'browser'>>
  )[String((this.document.defaultView?.navigator as { standalone?: boolean }).standalone)];

  /** `new`: Dieses Handy ist noch mit keinem Rechner gekoppelt. */
  readonly state = signal<
    'connecting' | 'new' | 'confirm' | 'copied' | 'compare' | 'open' | 'away' | 'outdated'
  >('connecting');
  readonly message = signal('');
  /** Die Zahl, die auch der Rechner zeigt, solange er auf die Bestätigung wartet. */
  readonly number = signal('');
  /** Der gelesene QR-Code, bis der Nutzer zustimmt. `replaces`: Dieses Handy gehört schon zu einem anderen Rechner. */
  readonly offer = signal<{ code: Code; replaces: boolean } | undefined>(undefined);

  constructor() {
    // Ist die Seite beim Scannen schon offen, ändert der Browser nur den Teil hinter dem #. Neu geladen läuft alles wie beim ersten Öffnen, und der Router schreibt das Geheimnis nicht zurück in die Adresse.
    const view = this.document.defaultView;
    const scanned = () => {
      if (readCode(this.document.location.hash)) this.document.location.reload();
    };
    view?.addEventListener('hashchange', scanned);
    // Solange der Nutzer den Belegritter vor sich hat, braucht er keine Benachrichtigung.
    const seen = () => {
      void this.current?.then((line) => this.visible(line)).catch(() => undefined);
      void this.lookAgain();
    };
    const again = setInterval(() => void this.lookAgain(), 10_000);
    this.document.addEventListener('visibilitychange', seen);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(again);
      view?.removeEventListener('hashchange', scanned);
      this.document.removeEventListener('visibilitychange', seen);
    });
  }

  /** Beim Öffnen der Seite. Steht ein QR-Code in der Adresse, fragt er erst: Den Link könnte auch ein Fremder geschickt haben, dann läge alles, was hier jemand eingibt, auf dessen Rechner. */
  async begin(): Promise<void> {
    const { location, defaultView } = this.document;
    const code = readCode(location.hash);
    // Das Geheimnis soll weder im Verlauf noch in einem Lesezeichen stehen bleiben.
    if (code) defaultView?.history.replaceState(null, '', location.pathname);
    try {
      if (code) await this.ask(code);
      else if (await this.store.read()) await this.line();
      else this.state.set('new');
    } catch (error) {
      await this.failed(error);
    }
  }

  /** Antwortet der Rechner nicht, probiert er es weiter, solange die Seite zu sehen ist. Der Nutzer schaltet nur den Rechner ein. */
  private async lookAgain(): Promise<void> {
    if (this.looking || this.state() !== 'away' || this.document.visibilityState !== 'visible')
      return;
    this.looking = true;
    try {
      await this.line();
    } catch (error) {
      if (error instanceof Outdated) await this.failed(error);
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
    setTimeout(() => void this.lookAgain(), 1000);
  }

  private async ask(code: Code): Promise<void> {
    const paired = await this.store.read();
    this.offer.set({ code, replaces: !!paired && paired.computer.shared !== code.shared });
    this.state.set('confirm');
  }

  /** Nimmt den QR-Code mit zur App auf dem Startbildschirm. Hier wird dann nichts gekoppelt. */
  async copy(): Promise<void> {
    const code = this.offer()?.code;
    if (!code) return;
    try {
      await this.clipboard().writeText(
        `${this.document.baseURI}#${code.room}.${code.shared}.${code.secret}`,
      );
      this.offer.set(undefined);
      this.state.set('copied');
    } catch {
      this.message.set('Das Kopieren hat nicht geklappt. Versuch es bitte noch einmal.');
    }
  }

  /** Setzt den QR-Code in der App auf dem Startbildschirm ein. Gefragt wird danach wie beim Scannen. */
  async paste(): Promise<void> {
    this.message.set('');
    let text: string;
    try {
      text = await this.clipboard().readText();
    } catch {
      this.message.set(
        'Ich durfte den Code nicht lesen. Tippe noch einmal auf „Code einsetzen“ und erlaube deinem iPhone das Einsetzen.',
      );
      return;
    }
    const code = readCode(text.trim().replace(/^[^#]*#/, '#'));
    if (!code) {
      this.message.set('Ich finde keinen Code. Kopiere ihn bitte noch einmal in Safari.');
      return;
    }
    try {
      await this.ask(code);
    } catch (error) {
      await this.failed(error);
    }
  }

  private clipboard(): Clipboard {
    const { defaultView } = this.document;
    if (!defaultView) throw new Error('Ohne Fenster gibt es keine Zwischenablage.');
    return defaultView.navigator.clipboard;
  }

  private async visible(line: PhoneLine): Promise<void> {
    const body = new TextEncoder().encode(String(this.document.visibilityState === 'visible'));
    await line.request('/api/visible', { method: 'POST', body });
  }

  /** Der Nutzer hat zugestimmt. */
  async accept(): Promise<void> {
    const offer = this.offer();
    this.message.set('');
    this.offer.set(undefined);
    try {
      if (offer) await this.pair(offer.code);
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

  private async pair({ secret, ...computer }: Code): Promise<void> {
    this.state.set('connecting');
    const own = await newPair();
    await this.store.tryOut(own).catch(notKept);
    const line = await this.open({ computer, own }, secret);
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
    secret?: string,
  ): Promise<PhoneLine> {
    const { documentElement, defaultView } = this.document;
    // Eine fremde Seite könnte den Belegritter einbetten und zu Klicks verleiten.
    if (defaultView?.top !== defaultView?.self)
      throw new Error('Öffne den Belegritter bitte direkt, nicht in einer anderen Seite.');
    const line = await this.openLine({
      relay: documentElement.dataset['handy'] ?? '',
      ...paired,
      ...(secret ? { secret } : {}),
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
    return line;
  }
}
