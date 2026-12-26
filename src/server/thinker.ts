import type { Assistant } from '../agent/assistant.ts';
import type { Reader } from '../agent/readReceipt.ts';
import { checkClaude, type Ledger } from '../agent/claude.ts';
import { costOf, messagesIn, newSince } from '../agent/ledger.ts';
import { explain } from '../core/words.ts';
import type { RequestStore } from '../storage/requestStore.ts';
import type { AccessStore } from './connection.ts';
import type { AssistantSetup, SentRow } from './protocol.ts';
import { Refused } from './workbench.ts';

/** Der eigene Schlüssel des Nutzers bei seinem KI-Anbieter. `agreedOn` ist der Tag, an dem er der Übertragung zugestimmt hat. */
export interface AiAccess { key: string; agreedOn: string; dollarsPerDay: number }

export interface Minds { assistant: Assistant; /** Liest einen Beleg, den Belegritter selbst nicht versteht. */ reader: Reader }

export interface ThinkerTools {
  access: AccessStore;
  requests: RequestStore;
  model: string;
  /** Baut zu einem Schlüssel, was mit dem Modell arbeitet. Jeder Zweck führt sein eigenes Protokoll. */
  build: (key: string, ledger: (purpose: string) => Ledger) => Minds;
  today: () => string;
  changed: () => void;
  check?: typeof checkClaude;
  /** Nur bei der Entwicklung: ein Schlüssel aus der Umgebung. Er wird nie gespeichert. */
  fixedKey?: string | undefined;
}

const host = 'api.anthropic.com';
const usualDollars = 2;

/** Verbindet Belegritter mit dem KI-Anbieter des Nutzers. Ohne seinen Schlüssel und seine Zustimmung geht dorthin nichts. */
export class Thinker {
  readonly #tools: ThinkerTools;
  #using: { ai: AiAccess } & Minds | undefined;
  #message: string | undefined;

  constructor(tools: ThinkerTools) {
    this.#tools = tools;
    if (tools.fixedKey) this.#use({ key: tools.fixedKey, agreedOn: tools.today(), dollarsPerDay: usualDollars });
  }

  get assistant(): Assistant | undefined { return this.#using?.assistant; }
  get reader(): Reader | undefined { return this.#using?.reader; }
  get model(): string { return this.#tools.model; }

  get setup(): AssistantSetup {
    const message = this.#message === undefined ? {} : { message: this.#message };
    if (!this.#using) return { state: 'off', ...message };
    return { state: 'on', model: this.#tools.model, spent: this.#tools.requests.spentOn(this.#tools.today()), dollarsPerDay: this.#using.ai.dollarsPerDay, ...(this.#tools.fixedKey ? { fixed: true } : {}), ...message };
  }

  /** Beim Start: der Schlüssel, der schon hinterlegt ist. */
  async open(): Promise<void> {
    if (this.#using) return;
    // Lässt sich der Speicher nicht lesen, sagt das schon die Verbindung zu Lexware.
    const ai = await this.#tools.access.read().then((a) => a?.ai, () => undefined);
    if (ai && !this.#using) { this.#use(ai); this.#tools.changed(); }
  }

  /** Aufgerufen wird das nur mit der Zustimmung des Nutzers. Der Schlüssel wird geprüft, bevor er gilt. */
  async connect(key: string): Promise<AssistantSetup> {
    this.#mayChange();
    await (this.#tools.check ?? checkClaude)(key, this.#tools.model).catch((error: unknown) => { throw new Refused('aiKey', explain(error)); });
    const ai = { key, agreedOn: this.#tools.today(), dollarsPerDay: this.#using?.ai.dollarsPerDay ?? usualDollars };
    this.#use(ai);
    await this.#keep(ai);
    return this.setup;
  }

  async limit(dollarsPerDay: number): Promise<AssistantSetup> {
    this.#mayChange();
    if (!this.#using) throw new Refused('aiOff', 'Der Assistent ist nicht eingerichtet.');
    this.#using.ai = { ...this.#using.ai, dollarsPerDay };
    await this.#keep(this.#using.ai);
    return this.setup;
  }

  /** Vergisst den Schlüssel auf diesem Rechner. Auch eine Arbeit, die gerade läuft, fragt danach nichts mehr. */
  async disconnect(): Promise<AssistantSetup> {
    this.#mayChange();
    this.#using = undefined;
    await this.#keep(undefined);
    return this.setup;
  }

  requests(): SentRow[] { return this.#tools.requests.list(); }
  sent(id: number): string {
    const text = this.#tools.requests.sent(id);
    if (text === undefined) throw new Refused('unknownRequest', 'Diese Anfrage steht nicht mehr im Protokoll.');
    return text;
  }

  #mayChange(): void { if (this.#tools.fixedKey) throw new Refused('aiFixed', 'Der Schlüssel kommt aus der Umgebung, in der Belegritter gestartet wurde. Hier lässt er sich nicht ändern.'); }

  #use(ai: AiAccess): void {
    const { requests, model, today, build, changed } = this.#tools;
    const ledger = (purpose: string): Ledger => { let before: string[] = []; return {
      begin: (asked) => {
        const using = this.#using?.ai;
        if (using?.key !== ai.key) throw new Error('Der Assistent ist ausgeschaltet.');
        if (requests.spentOn(today()) >= using.dollarsPerDay * 1_000_000) throw new Error(`Für heute ist dein Tageslimit von ${using.dollarsPerDay} Dollar für den Assistenten erreicht. Morgen geht es weiter, oder du stellst das Limit in der Übersicht höher. Bekannte Sätze gehen weiterhin.`);
        const messages = messagesIn(asked), sent = newSince(before, messages);
        before = messages;
        return requests.begin(today(), { host, model, purpose, sent });
      },
      finish: (id, answered) => { requests.finish(id, costOf(model, answered)); changed(); },
    }; };
    this.#using = { ai, ...build(ai.key, ledger) };
    this.#message = undefined;
  }

  async #keep(ai: AiAccess | undefined): Promise<void> {
    this.#message = undefined;
    try {
      const known = await this.#tools.access.read();
      if (!known) throw new Error('Den Schlüssel für den Assistenten merke ich mir nur, bis du Belegritter beendest.');
      const { ai: before, ...rest } = known;
      if (ai || before) await this.#tools.access.write({ ...rest, ...(ai ? { ai } : {}) });
    } catch (error) {
      // Zum Vergessen gab es ohne Speicher nichts. Ließ sich ein gespeicherter Schlüssel nicht löschen, muss der Nutzer das wissen.
      if (ai) this.#message = explain(error);
      else if (await this.#tools.access.read().then((a) => a?.ai !== undefined, () => true)) throw error;
    } finally { this.#tools.changed(); }
  }
}
