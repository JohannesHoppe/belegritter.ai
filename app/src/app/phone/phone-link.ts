import { DOCUMENT, Injectable, InjectionToken, inject, signal } from '@angular/core';
import { PhoneLine, newPair, readCode } from '../../../../src/remote/phone';
import { PhoneStore } from './phone-store';

/** Öffnet die Leitung zum Rechner; Tests setzen hier eine Attrappe ein. */
export const OPEN_LINE = new InjectionToken<typeof PhoneLine.open>('OPEN_LINE', {
  providedIn: 'root',
  factory: () => (tools) => PhoneLine.open(tools),
});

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
  readonly state = signal<'connecting' | 'new' | 'open' | 'away'>('connecting');
  readonly message = signal('');

  /** Beim Öffnen der Seite. Steht ein QR-Code in der Adresse, wird gekoppelt. */
  async begin(): Promise<void> {
    const { location, defaultView } = this.document;
    const code = readCode(location.hash);
    // Das Geheimnis soll weder im Verlauf noch in einem Lesezeichen stehen bleiben.
    if (code) defaultView?.history.replaceState(null, '', location.pathname);
    try {
      if (code) await this.pair(code);
      else if (await this.store.read()) await this.line();
      else this.state.set('new');
    } catch (error) {
      this.message.set(error instanceof Error ? error.message : '');
      this.state.set((await this.store.read().catch(() => undefined)) ? 'away' : 'new');
    }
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

  private async pair({
    secret,
    ...computer
  }: NonNullable<ReturnType<typeof readCode>>): Promise<void> {
    this.state.set('connecting');
    const own = await newPair();
    const line = await this.open({ computer, own }, secret);
    this.current = Promise.resolve(line);
    await this.store.write({ computer, own });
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
      ended: () => {
        this.current = undefined;
      },
    });
    this.message.set('');
    this.state.set('open');
    return line;
  }
}
