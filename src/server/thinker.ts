import { usualPrompt, type Assistant, type assistantWith } from '../agent/assistant.ts';
import type { Reader } from '../agent/readReceipt.ts';
import { gistOf, newSince } from '../agent/ledger.ts';
import { localChoices, usualServers, withRoom, type LocalChoice } from '../agent/localModel.ts';
import { checkMind, cloudIds, hostOf, nameOf, providerOf, type CloudId, type Ledger, type Mind, type MindName } from '../agent/providers.ts';
import { explain } from '../core/words.ts';
import type { OwnStore } from '../storage/ownStore.ts';
import type { RequestStore } from '../storage/requestStore.ts';
import { keep, type AccessStore } from './connection.ts';
import type { AiChoices, AssistantSetup, NewMind, Prompt, SentRow } from './protocol.ts';
import { Refused } from './workbench.ts';

/** Womit der Assistent denkt. `agreedOn` ist der Tag, an dem der Nutzer der Übertragung zugestimmt hat. */
export type AiAccess = Mind & { agreedOn: string; dollarsPerDay: number };

export interface Minds { assistant: Assistant; /** Liest einen Beleg, den Belegritter selbst nicht versteht. Das kann nicht jeder Anbieter. */ reader?: Reader; /** Für kurze Sätze, etwa eine Regel. */ helper: Helper }
export type Helper = Parameters<typeof assistantWith>[0];

export interface ThinkerTools {
  access: AccessStore;
  requests: RequestStore;
  prompts: Pick<OwnStore, 'own'>;
  /** Baut, was mit dem Modell arbeitet. Jeder Zweck führt sein eigenes Protokoll. */
  build: (mind: Mind, ledger: (purpose: string) => Ledger) => Minds;
  today: () => string;
  changed: () => void;
  check?: typeof checkMind;
  local?: { choices: () => Promise<LocalChoice[]>; withRoom: (choice: LocalChoice) => Promise<string> };
  /** Nur bei der Entwicklung: ein Zugang aus der Umgebung. Er wird nie gespeichert. */
  fixed?: Mind | undefined;
}

const usualDollars = 2;
/** Der Rest reicht dann noch, um etwas Angefangenes zu Ende zu bringen. */
const warnFrom = 0.75;

/** Verbindet Belegritter mit dem Modell, das der Nutzer gewählt hat. Ohne seine Zustimmung geht nichts hinaus. */
export class Thinker {
  readonly #tools: ThinkerTools;
  #using: { ai: AiAccess } & Minds | undefined;
  /** Zählt mit jeder Wahl weiter. Eine Arbeit mit dem vorigen Modell fragt danach nichts mehr. */
  #choice = 0;
  #message: string | undefined;
  #warned = '';

  constructor(tools: ThinkerTools) {
    this.#tools = tools;
    if (tools.fixed) this.#use({ ...tools.fixed, agreedOn: tools.today(), dollarsPerDay: usualDollars });
  }

  get assistant(): Assistant | undefined { return this.#using?.assistant; }
  get reader(): Reader | undefined { return this.#using?.reader; }
  get helper(): Helper | undefined { return this.#using?.helper; }
  get name(): MindName | undefined { return this.#using && nameOf(this.#using.ai); }

  /** Sagt je Tag und Limit einmal Bescheid, bevor der Assistent mitten in der Arbeit aufhört. */
  runsLow(): string | undefined {
    const { requests, today } = this.#tools, day = today(), ai = this.#using?.ai;
    if (!ai || ai.provider === 'local') return undefined;
    const spent = requests.spentOn(day), limit = ai.dollarsPerDay * 1_000_000, key = `${day} ${ai.dollarsPerDay}`;
    if (spent < limit * warnFrom || spent >= limit || this.#warned === key) return undefined;
    this.#warned = key;
    return `Dein Tageslimit von ${ai.dollarsPerDay} Dollar für den Assistenten ist bald erreicht, heute waren es etwa ${(spent / 1_000_000).toFixed(2).replace('.', ',')} Dollar. Danach arbeiten nur noch die Knöpfe und deine Regeln weiter. Höher stellen kannst du es in der Übersicht.`;
  }

  get setup(): AssistantSetup {
    const message = this.#message === undefined ? {} : { message: this.#message };
    if (!this.#using) return { state: 'off', ...message };
    const { ai } = this.#using;
    return { state: 'on', provider: ai.provider, modelId: ai.model, ...nameOf(ai), spent: this.#tools.requests.spentOn(this.#tools.today()), dollarsPerDay: ai.dollarsPerDay, ...(this.#tools.fixed ? { fixed: true } : {}), ...message };
  }

  /** Beim Start: der Schlüssel, der schon hinterlegt ist. */
  async open(): Promise<void> {
    if (this.#using) return;
    // Lässt sich der Speicher nicht lesen, sagt das schon die Verbindung zu Lexware.
    const ai = await this.#tools.access.read().then((a) => a?.ai, () => undefined);
    if (ai && !this.#using && (ai.provider === 'local' || cloudIds.includes(ai.provider))) { this.#use(ai); this.#tools.changed(); }
  }

  /** Was zur Wahl steht: die Anbieter und die Modelle, die schon auf diesem Rechner liegen. */
  async choices(): Promise<AiChoices> {
    return {
      cloud: cloudIds.map((id) => { const { name, place, keyPage, tip, models } = providerOf(id); return { id, name, place, keyPage, ...(tip ? { tip } : {}), models: models.map((m) => ({ id: m.id, name: m.name })) }; }),
      local: (await this.#local.choices()).map(({ id, name }) => ({ id, name })),
    };
  }

  /** Aufgerufen wird das nur mit der Zustimmung des Nutzers. Schlüssel und Modell werden geprüft, bevor sie gelten. Bleibt der Anbieter gleich, reicht der bekannte Schlüssel. */
  async connect({ provider, model, key }: Omit<NewMind, 'agreed'>): Promise<AssistantSetup> {
    this.#mayChange();
    const before = this.#using?.ai, mind = await this.#check(provider, model, key ?? (before && before.provider === provider && 'key' in before ? before.key : undefined)).catch((error: unknown) => { throw new Refused('aiKey', explain(error)); });
    const ai: AiAccess = { ...mind, agreedOn: this.#tools.today(), dollarsPerDay: before?.dollarsPerDay ?? usualDollars };
    this.#use(ai);
    await this.#keep(ai);
    return this.setup;
  }

  async #check(provider: CloudId | 'local', model: string, key: string | undefined): Promise<Mind> {
    if (provider === 'local') {
      const choice = (await this.#local.choices()).find((m) => m.id === model);
      if (!choice) throw new Error('Diese KI finde ich auf deinem Rechner gerade nicht. Starte bitte das Programm, in dem sie läuft, und versuch es dann noch einmal.');
      return { provider, model: await this.#local.withRoom(choice), at: choice.at };
    }
    if (!key) throw new Error(`Für ${providerOf(provider).name} fehlt mir noch dein Schlüssel.`);
    const mind = { provider, model, key };
    await (this.#tools.check ?? checkMind)(mind);
    return mind;
  }
  get #local() { return this.#tools.local ?? { choices: () => localChoices(usualServers), withRoom }; }

  async limit(dollarsPerDay: number): Promise<AssistantSetup> {
    this.#mayChange();
    if (!this.#using) throw new Refused('aiOff', 'Der Assistent ist nicht eingerichtet.');
    this.#using.ai = { ...this.#using.ai, dollarsPerDay };
    await this.#keep(this.#using.ai);
    return this.setup;
  }

  /** Vergisst Wahl und Schlüssel auf diesem Rechner. Auch eine Arbeit, die gerade läuft, fragt danach nichts mehr. */
  async disconnect(): Promise<AssistantSetup> {
    this.#mayChange();
    this.#using = undefined;
    await this.#keep(undefined);
    return this.setup;
  }

  get prompt(): Prompt { return { text: this.#tools.prompts.own ?? usualPrompt, usual: usualPrompt }; }
  /** Gilt ab der nächsten Nachricht. Wer den mitgelieferten unverändert speichert, bekommt auch dessen nächste Fassung. */
  instruct(text: string): Prompt {
    this.#tools.prompts.own = text === '' || text === usualPrompt ? undefined : text;
    return this.prompt;
  }

  requests(): SentRow[] { const { requests } = this.#tools; return requests.list().map((r) => ({ ...r, gist: gistOf(requests.sent(r.id) ?? '') })); }
  sent(id: number): string {
    const text = this.#tools.requests.sent(id);
    if (text === undefined) throw new Refused('unknownRequest', 'Diese Anfrage steht nicht mehr im Protokoll.');
    return text;
  }

  #mayChange(): void { if (this.#tools.fixed) throw new Refused('aiFixed', 'Der Schlüssel kommt aus der Umgebung, in der Belegritter gestartet wurde. Hier lässt er sich nicht ändern.'); }

  #use(ai: AiAccess): void {
    const { requests, today, build, changed } = this.#tools, choice = ++this.#choice, local = ai.provider === 'local', { model } = nameOf(ai);
    const ledger = (purpose: string): Ledger => { let before: string[] = []; return {
      begin: (messages) => {
        const using = this.#using?.ai;
        if (!using || choice !== this.#choice) throw new Error('Der Assistent ist ausgeschaltet.');
        // Was auf dem Rechner bleibt, kostet nichts und steht nicht unter dem, was gesendet wurde.
        if (local) return 0;
        if (requests.spentOn(today()) >= using.dollarsPerDay * 1_000_000) throw new Error(`Für heute ist dein Tageslimit von ${using.dollarsPerDay} Dollar für den Assistenten erreicht. Morgen geht es weiter, oder du stellst das Limit in der Übersicht höher. Die Knöpfe und deine Regeln arbeiten weiter.`);
        const sent = newSince(before, messages);
        before = messages;
        return requests.begin(today(), { host: hostOf(ai), model, purpose, sent });
      },
      finish: (id, cost) => { if (local) return; requests.finish(id, cost); changed(); },
    }; };
    this.#using = { ai, ...build(ai, ledger) };
    this.#message = undefined;
  }

  async #keep(ai: AiAccess | undefined): Promise<void> {
    this.#message = undefined;
    try {
      await keep(this.#tools.access, 'ai', ai);
    } catch (error) {
      // Zum Vergessen gab es ohne Speicher nichts. Ließ sich ein gespeicherter Schlüssel nicht löschen, muss der Nutzer das wissen.
      if (ai) this.#message = explain(error);
      else if (await this.#tools.access.read().then((a) => a?.ai !== undefined, () => true)) throw error;
    } finally { this.#tools.changed(); }
  }
}
