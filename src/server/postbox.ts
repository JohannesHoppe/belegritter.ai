import { explain } from '../core/words.ts';
import { Gmail, type Mailbox } from '../mail/gmail.ts';
import { signInToGoogle, type GoogleApp } from '../mail/googleSignIn.ts';
import type { MailStore } from '../storage/mailStore.ts';
import type { AccessStore } from './connection.ts';
import type { MailSetup } from './protocol.ts';

/** Der Zugang zum Postfach. Er liegt beim Schlüssel für Lexware, verschlüsselt mit den Mitteln des Betriebssystems. */
export interface MailAccess { refresh: string }

export interface PostboxTools {
  /** Womit sich Belegritter bei Google ausweist. Fehlt es, lässt sich kein Postfach verbinden. */
  app: GoogleApp | undefined;
  access: AccessStore;
  searches: Pick<MailStore, 'clear'>;
  /** Die Oberfläche soll neu nachsehen. */
  changed: () => void;
  signIn?: typeof signInToGoogle;
}

/** Verbindet Belegritter mit dem Postfach des Nutzers, nur zum Lesen. */
export class Postbox {
  readonly #tools: PostboxTools;
  #setup: MailSetup;
  #mailbox: Mailbox | undefined;
  #waiting: AbortController | undefined;

  constructor(tools: PostboxTools) {
    this.#tools = tools;
    this.#setup = { state: tools.app ? 'off' : 'unavailable' };
  }

  get setup(): MailSetup { return this.#setup; }
  get mailbox(): Mailbox | undefined { return this.#mailbox; }

  /** Beim Start: das Postfach, das schon verbunden ist. */
  async open(): Promise<void> {
    if (!this.#tools.app) return;
    // Lässt sich der Speicher nicht lesen, sagt das schon die Verbindung zu Lexware.
    const mail = await this.#tools.access.read().then((a) => a?.mail, () => undefined);
    if (mail && !this.#waiting) this.#use(this.#tools.app, mail);
  }

  /** Beginnt die Anmeldung. Die Adresse in der Antwort öffnet der Nutzer in seinem Browser. */
  async connect(): Promise<MailSetup> {
    const { app } = this.#tools;
    if (!app) return this.#setup;
    this.#waiting?.abort();
    const waiting = this.#waiting = new AbortController();
    const { promise: ready, resolve } = Promise.withResolvers<void>();
    const done = (this.#tools.signIn ?? signInToGoogle)(app, (url) => {
      if (this.#waiting === waiting) this.#show({ state: 'waiting', url });
      resolve();
    }, { signal: waiting.signal }).then(async ({ refresh }) => {
      if (this.#waiting !== waiting) return;
      const mail = { refresh };
      this.#tools.searches.clear();
      this.#use(app, mail);
      await this.#keep(mail).catch((error: unknown) => { this.#show({ state: 'on', message: explain(error) }); });
    }, (error: unknown) => {
      if (this.#waiting === waiting) this.#show({ state: this.#mailbox ? 'on' : 'off', message: explain(error) });
    }).finally(() => { if (this.#waiting === waiting) this.#waiting = undefined; });
    await Promise.race([ready, done]);
    return this.#setup;
  }

  /** Vergisst das Postfach auf diesem Rechner. Die Erlaubnis bei Google entzieht der Nutzer dort. */
  async disconnect(): Promise<MailSetup> {
    this.#waiting?.abort();
    this.#waiting = undefined;
    await this.#keep(undefined);
    this.#mailbox = undefined;
    this.#show({ state: 'off' });
    return this.#setup;
  }

  /** Google lässt Belegritter nicht mehr hinein, etwa nach einem neuen Passwort. */
  expired(message: string): void {
    this.#mailbox = undefined;
    this.#show({ state: 'off', message });
  }

  #use(app: GoogleApp, { refresh }: MailAccess): void {
    this.#mailbox = new Gmail(app, refresh);
    this.#show({ state: 'on' });
  }

  #show(setup: MailSetup): void {
    this.#setup = setup;
    this.#tools.changed();
  }

  async #keep(mail: MailAccess | undefined): Promise<void> {
    const known = await this.#tools.access.read();
    if (!known) throw new Error('Den Zugang zu deinem Postfach merke ich mir nur, bis du den Belegritter beendest.');
    const { mail: before, ...rest } = known;
    if (mail || before) await this.#tools.access.write({ ...rest, ...(mail ? { mail } : {}) });
  }
}
