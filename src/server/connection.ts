import { LexwareError, type PublicApi } from '../lexware/publicApi.ts';
import type { Setup } from './protocol.ts';
import { Refused } from './workbench.ts';

/** Der Zugang zu Lexware, wie ihn die Hülle verschlüsselt aufbewahrt. */
export interface Access { key: string; organizationId: string }

export interface AccessStore {
  /** Wirft mit einem Satz für den Nutzer, wenn sich Gespeichertes nicht lesen lässt. */
  read(): Promise<Access | undefined>;
  /** Wirft mit einem Satz für den Nutzer, wenn sich nichts sicher ablegen lässt. */
  write(access: Access): Promise<void>;
}

const wrongKey = 'Lexware kennt diesen Schlüssel nicht. Kopiere ihn bitte noch einmal vollständig, oder erstelle einen neuen.';
const unreachable = 'Ich erreiche Lexware gerade nicht. Prüfe deine Internetverbindung und versuch es noch einmal.';

function explain(error: unknown): string {
  if (error instanceof LexwareError) {
    return error.status === 401 ? wrongKey
      : error.status === 403 ? 'Diesem Schlüssel fehlen Berechtigungen. Erstelle in Lexware bitte einen neuen mit allen Berechtigungen.'
      : 'Lexware antwortet gerade nicht richtig. Versuch es bitte in ein paar Minuten noch einmal.';
  }
  // So meldet Node.js jede gescheiterte Verbindung und jede abgelaufene Wartezeit.
  if (error instanceof TypeError || (error instanceof DOMException && error.name === 'TimeoutError')) return unreachable;
  return (error as Error).message.split('\n')[0]!;
}

export interface Practising { begin(): Promise<void>; end(): Promise<void> }

/** Verbindet Belegritter mit Lexware: beim Start mit dem gespeicherten Schlüssel, sonst mit dem, den der Nutzer eingibt. */
export class Connection {
  readonly #store: AccessStore;
  readonly #api: Pick<PublicApi, 'get' | 'useKey'>;
  readonly #start: () => Promise<void>;
  #setup: Setup = { state: 'missing' };
  readonly #practice: Practising;
  #opening: Promise<void> | undefined;

  constructor(store: AccessStore, api: Pick<PublicApi, 'get' | 'useKey'>, start: () => Promise<void>, practice: Practising) {
    this.#practice = practice;
    this.#store = store;
    this.#api = api;
    this.#start = start;
  }

  get ready(): boolean { return this.#setup.state === 'ready'; }

  /** Der Stand, sobald ein laufender Versuch zu Ende ist. */
  async setup(): Promise<Setup> {
    await this.#opening;
    return this.#setup;
  }

  /** Ohne Schlüssel ein neuer Versuch mit dem gespeicherten. */
  async open(key?: string): Promise<Setup> {
    // Schon verbunden gibt es nichts zu tun. Zwei Versuche zugleich könnten verschiedene Schlüssel mischen.
    while (this.#opening) await this.#opening;
    if (this.ready) {
      if (key !== undefined && this.#setup.practice) throw new Refused('practice', 'Verlass zuerst den Übungsbetrieb.');
      if (key !== undefined) throw new Refused('connected', 'Belegritter ist schon mit Lexware verbunden.');
      return this.#setup;
    }
    this.#opening = (key === undefined ? this.#openStored() : this.#openNew(key)).finally(() => { this.#opening = undefined; });
    await this.#opening;
    return this.#setup;
  }

  /** Der Übungsbetrieb steht nur offen, solange Belegritter nicht mit Lexware verbunden ist. */
  async practise(on: boolean): Promise<Setup> {
    while (this.#opening) await this.#opening;
    if (on === (this.#setup.practice === true)) return this.#setup;
    if (on && this.ready) throw new Refused('connected', 'Belegritter ist schon mit Lexware verbunden.');
    this.#opening = (on ? this.#practice.begin().then(() => { this.#setup = { state: 'ready', practice: true }; }) : this.#practice.end().then(() => this.#openStored())).finally(() => { this.#opening = undefined; });
    await this.#opening;
    return this.#setup;
  }

  async #openStored(): Promise<void> {
    let stored: Access | undefined;
    try {
      stored = await this.#store.read();
    } catch (error) {
      this.#setup = { state: 'missing', message: explain(error) };
      return;
    }
    if (!stored) { this.#setup = { state: 'missing' }; return; }
    try {
      this.#api.useKey(stored.key);
      await this.#start();
      this.#setup = { state: 'ready' };
    } catch (error) {
      // Abgelaufene Schlüssel löscht Lexware. Dann hilft nur ein neuer, sonst genügt ein neuer Versuch.
      const gone = error instanceof LexwareError && [401, 403].includes(error.status);
      this.#setup = gone ? { state: 'missing', message: 'Lexware nimmt deinen gespeicherten Schlüssel nicht mehr an. Erstelle bitte einen neuen.' } : { state: 'failed', message: explain(error) };
    }
  }

  async #openNew(key: string): Promise<void> {
    let organizationId: string;
    try {
      // Unlesbar Gespeichertes ersetzt der neue Schlüssel.
      const known = await this.#store.read().catch(() => undefined);
      this.#api.useKey(key);
      ({ organizationId } = await this.#api.get<{ organizationId: string }>('/profile'));
      // Regeln, Rückfragen und Logbuch gehören zu einem Betrieb. Ein zweiter würde sie vermischen.
      if (known?.organizationId && known.organizationId !== organizationId) throw new Error('Dieser Schlüssel gehört zu einem anderen Betrieb. Belegritter führt nur einen. Nimm bitte einen Schlüssel aus dem Lexware-Konto, mit dem du angefangen hast.');
      await this.#start();
    } catch (error) {
      throw new Refused('key', explain(error));
    }
    try {
      await this.#store.write({ key, organizationId });
      this.#setup = { state: 'ready' };
    } catch (error) {
      this.#setup = { state: 'ready', message: explain(error) };
    }
  }
}
