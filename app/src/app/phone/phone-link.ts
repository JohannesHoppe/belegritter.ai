import { DestroyRef, DOCUMENT, Injectable, InjectionToken, inject, signal } from '@angular/core';
import { PhoneLine, newPair, readCode } from '../../../../src/remote/phone';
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

  /** `new`: Dieses Handy ist noch mit keinem Rechner gekoppelt. */
  readonly state = signal<'connecting' | 'new' | 'confirm' | 'compare' | 'open' | 'away'>(
    'connecting',
  );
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
    inject(DestroyRef).onDestroy(() => view?.removeEventListener('hashchange', scanned));
  }

  /** Beim Öffnen der Seite. Steht ein QR-Code in der Adresse, fragt er erst: Den Link könnte auch ein Fremder geschickt haben, dann läge alles, was hier jemand eingibt, auf dessen Rechner. */
  async begin(): Promise<void> {
    const { location, defaultView } = this.document;
    const code = readCode(location.hash);
    // Das Geheimnis soll weder im Verlauf noch in einem Lesezeichen stehen bleiben.
    if (code) defaultView?.history.replaceState(null, '', location.pathname);
    try {
      const paired = await this.store.read();
      if (code) {
        this.offer.set({ code, replaces: !!paired && paired.computer.shared !== code.shared });
        this.state.set('confirm');
      } else if (paired) await this.line();
      else this.state.set('new');
    } catch (error) {
      await this.failed(error);
    }
  }

  /** Der Nutzer hat zugestimmt. */
  async accept(): Promise<void> {
    const offer = this.offer();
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
    this.state.set('connecting');
    await this.begin();
  }

  private async failed(error: unknown): Promise<void> {
    // Eine DOMException kommt vom Browser und nicht von uns.
    this.message.set(
      error instanceof Error && !(error instanceof DOMException) ? error.message : '',
    );
    this.state.set((await this.store.read().catch(() => undefined)) ? 'away' : 'new');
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
