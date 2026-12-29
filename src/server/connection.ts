import type { KnownToOpenAi } from '../agent/chatGptSignIn.ts';
import { explain } from '../core/words.ts';
import { LexwareError, type PublicApi, isStop } from '../lexware/publicApi.ts';
import type { KeyStep, Terms } from '../lexware/createKey.ts';
import type { MailAccess } from './postbox.ts';
import type { AiAccess } from './thinker.ts';
import type { Setup } from './protocol.ts';
import { Refused } from './workbench.ts';

/** Alle Zugänge, wie die Hülle sie verschlüsselt aufbewahrt. */
export interface Access { /** Fehlt mit `organizationId`, solange nur der Assistent eingerichtet ist. */ key?: string; organizationId?: string; /** Fehlt, solange kein Postfach verbunden ist. */ mail?: MailAccess; /** Fehlt, solange der Assistent nicht eingerichtet ist. */ ai?: AiAccess; /** Woran OpenAI diese Installation wiedererkennt. Ein Zugang ist es nicht, deshalb bleibt es nach dem Trennen. */ openai?: KnownToOpenAi }

export interface AccessStore {
  /** Wirft mit einem Satz für den Nutzer, wenn sich Gespeichertes nicht lesen lässt. */
  read(): Promise<Access | undefined>;
  /** Wirft mit einem Satz für den Nutzer, wenn sich nichts sicher ablegen lässt. */
  write(access: Access): Promise<void>;
}

const changing = new WeakMap<AccessStore, Promise<void>>();

/**
 * Der einzige Weg, etwas am Gespeicherten zu ändern. Lesen und Schreiben sind ein Schritt, und je Speicher läuft einer nach dem anderen.
 * Postfach, Assistent und Lexware teilen sich einen Speicher. Sonst brächte der eine zurück, was der andere gerade entfernt hat.
 */
function change(store: AccessStore, to: (now: Access) => Access | undefined, { unreadable }: { unreadable?: 'replace' } = {}): Promise<void> {
  const done = (changing.get(store) ?? Promise.resolve()).then(async () => {
    const next = to(await store.read().catch((error: unknown) => { if (unreadable) return undefined; throw error; }) ?? {});
    if (next) await store.write(next);
  });
  changing.set(store, done.catch(() => undefined));
  return done;
}

/** Merkt sich einen Zugang neben den anderen oder vergisst ihn. */
export const keep = <K extends 'mail' | 'ai' | 'openai'>(store: AccessStore, what: K, value: Access[K] | undefined): Promise<void> =>
  change(store, ({ [what]: before, ...rest }) => value || before ? { ...rest, ...(value ? { [what]: value } : {}) } : undefined);

const wrongKey = 'Lexware kennt diesen Schlüssel nicht. Kopiere ihn bitte noch einmal vollständig, oder erstelle einen neuen.';
const otherCompany = 'Dieser Schlüssel gehört zu einem anderen Betrieb. Der Belegritter führt nur einen. Nimm bitte einen Schlüssel aus dem Lexware-Konto, mit dem du angefangen hast.';

function why(error: unknown): string {
  if (error instanceof LexwareError) {
    return error.status === 401 ? wrongKey
      : error.status === 403 ? 'Diesem Schlüssel fehlen Berechtigungen. Erstelle in Lexware bitte einen neuen mit allen Berechtigungen.'
      : 'Lexware antwortet gerade nicht richtig. Versuch es bitte in ein paar Minuten noch einmal.';
  }
  return explain(error);
}

/** Der Betrieb, dem die gespeicherten Daten gehören. */
export interface Owned { readonly owner: string | undefined; own(organizationId: string): void }
export interface Practising { begin(): Promise<void>; end(): Promise<void> }
/** Holt einen neuen Schlüssel aus dem Lexware-Fenster, in dem sich der Nutzer anmeldet. */
export interface Fetching { create(report: (step: KeyStep, terms?: Terms) => void, agreed: (terms: Terms) => boolean): Promise<string>; stop(): void }

/** Verbindet Belegritter mit Lexware: beim Start mit dem gespeicherten Schlüssel, sonst mit dem, den der Nutzer eingibt. */
export class Connection {
  readonly #store: AccessStore;
  readonly #api: Pick<PublicApi, 'get' | 'useKey'>;
  readonly #start: () => Promise<void>;
  #state: Setup = { state: 'missing' };
  #left = new AbortController();
  get #setup(): Setup { return this.#state; }
  set #setup(next: Setup) {
    const now = this.#state;
    this.#state = next;
    if (now.state !== 'ready' || (next.state === 'ready' && now.practice === next.practice)) return;
    this.#left.abort();
    this.#left = new AbortController();
  }
  readonly #practice: Practising;
  readonly #owned: Owned;
  #opening: Promise<void> | undefined;
  readonly #fetching: Fetching;
  /** Solange sich der Nutzer im Lexware-Fenster anmeldet. */
  #fetched: Promise<void> | undefined;
  /** Adresse der Bedingungen, denen der Nutzer in diesem Anlauf zugestimmt hat. */
  #agreed: string | undefined;

  constructor(store: AccessStore, api: Pick<PublicApi, 'get' | 'useKey'>, start: () => Promise<void>, practice: Practising, owned: Owned, fetching: Fetching) {
    this.#fetching = fetching;
    this.#owned = owned;
    this.#practice = practice;
    this.#store = store;
    this.#api = api;
    this.#start = start;
  }

  /** Endet, sobald er den jetzigen Betrieb verlässt, auch den Übungsbetrieb. */
  get left(): AbortSignal { return this.#left.signal; }
  get ready(): boolean { return this.#setup.state === 'ready'; }

  /** Der Stand, sobald ein laufender Versuch zu Ende ist. */
  async setup(): Promise<Setup> {
    await this.#opening;
    return this.#setup;
  }

  /** Öffnet Lexware und kommt sofort zurück. `waiting` sagt, worauf es gerade ankommt, bis der Schlüssel da ist. */
  async signIn(): Promise<Setup> {
    while (this.#opening) await this.#opening;
    if (this.ready) throw new Refused('connected', 'Der Belegritter ist schon mit Lexware verbunden.');
    if (this.#fetched) return this.#setup;
    let given = true;
    this.#agreed = undefined;
    const fetching = this.#fetching.create((waiting, terms) => { if (given) this.#setup = { state: 'missing', waiting, ...(terms ? { terms } : {}) }; }, (terms) => given && terms.url === this.#agreed);
    this.#setup = { state: 'missing', waiting: 'signIn' };
    this.#fetched = fetching.then((key) => (this.#opening = this.#openNew(key).finally(() => { this.#opening = undefined; }))).catch((error: unknown) => {
      this.#setup = { state: 'missing', ...(isStop(error) ? {} : { message: explain(error) }) };
    }).finally(() => { given = false; this.#fetched = undefined; });
    return this.#setup;
  }

  /** Das Ja des Nutzers zu den Bedingungen, die er gerade sieht. Es gilt nur für diesen Anlauf. */
  agree(url: string): Setup {
    const { waiting, terms } = this.#setup;
    if (waiting !== 'agree' || terms?.url !== url) throw new Refused('terms', 'Darüber gibt es gerade nichts zu entscheiden. Fang bitte noch einmal an.');
    this.#agreed = url;
    return this.#setup = { state: 'missing', waiting: 'create' };
  }

  /** Der Nutzer will sich doch nicht anmelden oder gibt den Schlüssel selbst ein. */
  async cancel(): Promise<Setup> {
    if (this.#fetched && !this.#opening) this.#fetching.stop();
    await this.#fetched;
    return this.setup();
  }

  /** Ohne Schlüssel ein neuer Versuch mit dem gespeicherten. */
  async open(key?: string): Promise<Setup> {
    await this.cancel();
    // Schon verbunden gibt es nichts zu tun. Zwei Versuche zugleich könnten verschiedene Schlüssel mischen.
    while (this.#opening) await this.#opening;
    if (this.ready) {
      if (key !== undefined && this.#setup.practice) throw new Refused('practice', 'Verlass zuerst den Übungsbetrieb.');
      if (key !== undefined) throw new Refused('connected', 'Der Belegritter ist schon mit Lexware verbunden.');
      return this.#setup;
    }
    this.#opening = (key === undefined ? this.#openStored() : this.#openNew(key)).finally(() => { this.#opening = undefined; });
    await this.#opening;
    return this.#setup;
  }

  /** Der Übungsbetrieb steht nur offen, solange Belegritter nicht mit Lexware verbunden ist. */
  async practise(on: boolean): Promise<Setup> {
    await this.cancel();
    while (this.#opening) await this.#opening;
    if (on === (this.#setup.practice === true)) return this.#setup;
    if (on && this.ready) throw new Refused('connected', 'Der Belegritter ist schon mit Lexware verbunden.');
    this.#opening = (on ? this.#practice.begin().then(() => { this.#setup = { state: 'ready', practice: true }; }) : this.#practice.end().then(() => {
      // Bis der eigene Betrieb geprüft ist, darf weder der Takt noch die Oberfläche damit arbeiten.
      this.#setup = { state: 'missing' };
      return this.#openStored();
    })).finally(() => { this.#opening = undefined; });
    await this.#opening;
    return this.#setup;
  }

  async #openStored(): Promise<void> {
    let stored: Access | undefined;
    try {
      stored = await this.#store.read();
    } catch (error) {
      this.#setup = { state: 'missing', message: why(error) };
      return;
    }
    if (!stored?.key) { this.#setup = { state: 'missing' }; return; }
    try {
      this.#api.useKey(stored.key);
      await this.#startOwn();
      this.#setup = { state: 'ready' };
    } catch (error) {
      // Abgelaufene Schlüssel löscht Lexware. Dann hilft nur ein neuer, sonst genügt ein neuer Versuch.
      const gone = error instanceof LexwareError && [401, 403].includes(error.status);
      this.#setup = gone ? { state: 'missing', message: 'Lexware nimmt deinen gespeicherten Schlüssel nicht mehr an. Erstelle bitte einen neuen.' } : { state: 'failed', message: why(error) };
    }
  }

  /** Regeln, Rückfragen und Logbuch gehören zu einem Betrieb. Ein zweiter würde sie vermischen. */
  async #startOwn(known?: string): Promise<void> {
    const organizationId = known ?? (await this.#api.get<{ organizationId: string }>('/profile')).organizationId;
    if (this.#owned.owner !== undefined && this.#owned.owner !== organizationId) throw new Error(otherCompany);
    await this.#start();
    this.#owned.own(organizationId);
  }

  async #openNew(key: string): Promise<void> {
    let organizationId: string;
    try {
      // Unlesbar Gespeichertes ersetzt der neue Schlüssel.
      const known = await this.#store.read().catch(() => undefined);
      this.#api.useKey(key);
      ({ organizationId } = await this.#api.get<{ organizationId: string }>('/profile'));
      // Kennen die gespeicherten Daten ihren Betrieb, entscheiden sie. Der alte Schlüssel kann nach einer Rücksicherung zu einem anderen gehören.
      if (this.#owned.owner === undefined && known?.organizationId && known.organizationId !== organizationId) throw new Error(otherCompany);
      await this.#startOwn(organizationId);
    } catch (error) {
      throw new Refused('key', why(error));
    }
    try {
      await change(this.#store, (now) => ({ ...now, key, organizationId }), { unreadable: 'replace' });
      this.#setup = { state: 'ready' };
    } catch (error) {
      this.#setup = { state: 'ready', message: why(error) };
    }
  }
}
