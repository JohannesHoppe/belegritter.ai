import { usualPrompt, type Assistant, type assistantWith } from '../agent/assistant.ts';
import type { Reader } from '../agent/readReceipt.ts';
import { gistOf, legible, newSince, LimitReached } from '../agent/ledger.ts';
import { localChoices, usualServers, withRoom, type LocalChoice } from '../agent/localModel.ts';
import { KeyRefused, checkMind, cloudIds, hostOf, nameOf, providerOf, type CloudId, type Ledger, type Mind, type MindName } from '../agent/providers.ts';
import { SignedOut } from '../agent/chatGptSignIn.ts';
import { signIns } from '../agent/signIns.ts';
import { explain } from '../core/words.ts';
import type { OwnStore } from '../storage/ownStore.ts';
import type { RequestStore } from '../storage/requestStore.ts';
import { keep, type AccessStore } from './connection.ts';
import type { AiChoices, AssistantSetup, NewMind, Prompt, SentRow } from './protocol.ts';
import { Refused } from './workbench.ts';

/** Womit der Assistent denkt. `agreedOn` ist der Tag, an dem der Nutzer der Übertragung zugestimmt hat. */
export type AiAccess = Mind & { agreedOn: string };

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
  /** Zurück kommt das Modell, mit dem es losgehen kann. */
  check?: (mind: Mind & { provider: CloudId }) => Promise<string | void>;
  signIns?: typeof signIns;
  local?: { choices: () => Promise<LocalChoice[]>; withRoom: (choice: LocalChoice) => Promise<string> };
  /** Nur bei der Entwicklung: ein Zugang aus der Umgebung. Er wird nie gespeichert. */
  fixed?: Mind | undefined;
}

/** So viel kostet an einem Tag nur ein sehr großer Rückstand. Sonst läuft etwas im Kreis, deshalb hält der Assistent an und macht erst nach einem Ja weiter. Kein Limit zum Einstellen: Wie viel er ausgeben will, bestimmt der Nutzer mit dem Guthaben beim Anbieter. */
const runawayMicros = 100_000_000;

const off = 'Der Assistent ist ausgeschaltet.';
const gone = 'Diese Anmeldung gilt nicht mehr, du hast inzwischen etwas anderes gewählt.';
const sensitiveAdvice = 'Du arbeitest mit besonders sensiblen Daten. Wir empfehlen dringend eine KI auf deinem Rechner oder einen Anbieter aus Europa.';

/** Verbindet Belegritter mit dem Modell, das der Nutzer gewählt hat. Ohne seine Zustimmung geht nichts hinaus. */
export class Thinker {
  readonly #tools: ThinkerTools;
  #using: { ai: AiAccess } & Minds | undefined;
  /** Zählt mit jeder Wahl weiter. Eine Arbeit mit dem vorigen Modell fragt danach nichts mehr. */
  #choice = 0;
  /** Gilt die Wahl nicht mehr, geht auch eine Anfrage nicht mehr hinaus, die gerade auf den nächsten Versuch wartet. */
  #valid = new AbortController();
  /** Zählt jedes Einrichten und Trennen. Antwortet der Anbieter erst danach, gilt die ältere Wahl nicht mehr. */
  #asked = 0;
  #message: string | undefined;
  /** Die letzte Anmeldung kam nicht zurück oder ist gescheitert. */
  #stuck = false;
  /** Die Anmeldung beim Anbieter, die gerade im Browser läuft oder zuletzt lief. */
  #signingIn: { stop: AbortController; done: Promise<AssistantSetup> } | undefined;
  /** Holt gerade einen neuen Zugang. Zwei gleichzeitig würden einander ungültig machen. */
  #renewing: Promise<string> | undefined;
  /** Bis wohin er nach einem Ja an diesem Tag weiterarbeiten darf. */
  #allowed = { day: '', until: 0 };

  constructor(tools: ThinkerTools) {
    this.#tools = tools;
    if (tools.fixed) this.#use({ ...tools.fixed, agreedOn: tools.today() });
  }

  get assistant(): Assistant | undefined { return this.#using?.assistant; }
  get reader(): Reader | undefined { return this.#using?.reader; }
  get helper(): Helper | undefined { return this.#using?.helper; }
  get name(): MindName | undefined { return this.#using && nameOf(this.#using.ai); }

  /** Der Nutzer will nach der Notbremse weitermachen. Beim nächsten Mal hält sie wieder. */
  goOn(): void { const { requests, today } = this.#tools, day = today(); this.#allowed = { day, until: requests.spentOn(day) + runawayMicros }; }

  /** `sensitive`: Der Betrieb arbeitet mit besonders heiklen Daten, etwa mit Patienten. */
  setupFor(sensitive: boolean): AssistantSetup {
    const ai = this.#using?.ai;
    return { ...this.setup, ...(sensitive && ai && ai.provider !== 'local' && !providerOf(ai.provider).europe ? { advice: sensitiveAdvice } : {}) };
  }
  get setup(): AssistantSetup {
    const message = this.#message === undefined ? {} : { message: this.#message };
    if (!this.#using) return { state: 'off', ...message };
    const { ai } = this.#using, { contract, plan } = ai.provider === 'local' ? {} : providerOf(ai.provider);
    return { state: 'on', provider: ai.provider, modelId: ai.model, ...nameOf(ai), ...(contract ? { contract } : {}), ...(plan ? { usage: plan.usage } : {}), spent: this.#tools.requests.spentOn(this.#tools.today()), ...(this.#tools.fixed ? { fixed: true } : {}), ...message };
  }

  /** Beim Start: der Schlüssel, der schon hinterlegt ist. */
  async open(): Promise<void> {
    if (this.#using) return;
    // Lässt sich der Speicher nicht lesen, sagt das schon die Verbindung zu Lexware.
    const ai = await this.#tools.access.read().then((a) => a?.ai, () => undefined);
    if (ai && !this.#using && (ai.provider === 'local' || cloudIds.includes(ai.provider))) { this.#use(ai); this.#tools.changed(); }
  }

  /** Was zur Wahl steht: die Anbieter und die Modelle, die schon auf diesem Rechner liegen. */
  async choices(sensitive = false): Promise<AiChoices> {
    return {
      ...(sensitive ? { advice: sensitiveAdvice } : {}),
      cloud: cloudIds.map((id) => { const { name, place, country, contract, data, signIn, note, way, models } = providerOf(id); return { id, name, place, country, contract, data, ...(signIn ? { signIn } : {}), ...(note ? { note } : {}), way, models: models.map((m) => ({ id: m.id, name: m.name, ...(m.data ? { data: m.data } : {}) })) }; }),
      local: (await this.#local.choices()).map(({ id, name }) => ({ id, name })),
    };
  }

  /** Aufgerufen wird das nur mit der Zustimmung des Nutzers. Schlüssel und Modell werden geprüft, bevor sie gelten. Bleibt der Anbieter gleich, reicht der bekannte Schlüssel. */
  async connect({ provider, model, key }: Omit<NewMind, 'agreed'>): Promise<AssistantSetup> {
    this.#mayChange();
    const asked = ++this.#asked;
    this.#signingIn?.stop.abort();
    let fresh: string | undefined;
    // Ist die Anmeldung dort abgelaufen, bleibt der alte Zugang stehen, und die Prüfung lehnt ihn gleich ab.
    if (provider !== 'local' && this.#using?.ai.provider === provider) fresh = await this.#fresh().catch((error: unknown) => { if (error instanceof SignedOut) return undefined; throw new Refused('aiKey', explain(error)); });
    const before = this.#using?.ai, known = key ?? (before && before.provider === provider && 'key' in before ? this.#lasting(before) ? fresh : before.key : undefined), signsIn = provider !== 'local' && providerOf(provider).signIn;
    if (signsIn && !known) return this.#signIn(provider, model, asked);
    let mind: Mind;
    try { mind = await this.#check(provider, model, known); } catch (error) {
      // Hat der Nutzer den Schlüssel dort gelöscht, hilft nur eine neue Anmeldung.
      if (signsIn && !key && error instanceof KeyRefused && asked === this.#asked) return this.#signIn(provider, model, asked);
      throw new Refused('aiKey', explain(error));
    }
    if (asked !== this.#asked) throw new Refused('aiKey', 'Diese Auswahl gilt nicht mehr, du hast inzwischen etwas anderes gewählt.');
    const ai: AiAccess = { ...mind, agreedOn: this.#tools.today() };
    this.#use(ai);
    await this.#keep(ai);
    if (before && before.provider !== ai.provider) void this.#leave(before);
    return this.setup;
  }

  /** Beginnt die Anmeldung beim Anbieter. Die Adresse in der Antwort öffnet der Nutzer in seinem Browser, danach geht alles von selbst weiter. */
  async #signIn(provider: CloudId, model: string, asked: number): Promise<AssistantSetup> {
    const stop = new AbortController(), { promise: url, resolve, reject } = Promise.withResolvers<string>();
    const enter = (this.#tools.signIns ?? signIns)[provider]!.enter, before = provider === 'chatgpt' ? await this.#tools.access.read().then((a) => a?.openai, () => undefined) : undefined;
    // VORBILD, BITTE NICHT ENTFERNEN: Der Eintrag bei OpenAI gilt nur für ein Konto. Mit einem anderen bleibt der Nutzer dort auf einer Fehlerseite stehen, und nur ein neuer Eintrag hilft: https://github.com/anomalyco/opencode/pull/64945, angesehen am 28.12.2026.
    const known = before && this.#stuck ? { host: before.host } : before;
    // Wer inzwischen getrennt oder anders gewählt hat, soll sich hier nicht mehr anmelden. Abbrechen lässt sich erst, was unten in `#signingIn` steht.
    if (asked !== this.#asked) throw new Refused('aiKey', gone);
    const done = enter(resolve, { signal: stop.signal, known }).catch((error: unknown) => { this.#stuck = true; throw error; }).then((key) => {
      if (stop.signal.aborted) throw new Error(gone);
      this.#stuck = false;
      return this.connect({ provider, model, key });
    }).catch((error: unknown) => { throw error instanceof Refused ? error : new Refused('aiKey', explain(error)); });
    this.#signingIn = { stop, done };
    done.catch(reject);
    return { ...this.setup, waiting: await url };
  }
  /** Antwortet, sobald die Anmeldung im Browser geklappt hat oder gescheitert ist. */
  signedIn(): Promise<AssistantSetup> { return this.#signingIn?.done ?? Promise.resolve(this.setup); }

  async #check(provider: CloudId | 'local', model: string, key: string | undefined): Promise<Mind> {
    if (provider === 'local') {
      const choice = (await this.#local.choices()).find((m) => m.id === model);
      if (!choice) throw new Error('Diese KI finde ich auf deinem Rechner gerade nicht. Starte bitte das Programm, in dem sie läuft, und versuch es dann noch einmal.');
      return { provider, model: await this.#local.withRoom(choice), at: choice.at };
    }
    if (!key) throw new Error(`Für ${providerOf(provider).name} fehlt mir noch dein Schlüssel.`);
    const mind = { provider, model, key };
    return { ...mind, model: await (this.#tools.check ?? checkMind)(mind) ?? model };
  }
  #lasting({ provider }: Mind) { return provider === 'local' ? undefined : (this.#tools.signIns ?? signIns)[provider]?.lasting; }

  /** Der Zugang, der gerade gilt. Läuft er bald ab, holt er vorher einen neuen und merkt ihn sich. */
  async #fresh(): Promise<string> {
    const using = this.#using, ai = using?.ai;
    if (!ai || ai.provider === 'local') throw new Error(off);
    const lasting = this.#lasting(ai);
    if (!lasting?.isStale(ai.key)) return ai.key;
    return this.#renewing ??= lasting.renew(ai.key).then(async (key) => {
      if (this.#using !== using) throw new Error(off);
      using.ai = { ...ai, key };
      if (!this.#tools.fixed) await this.#keep(using.ai);
      return key;
    }).finally(() => { this.#renewing = undefined; });
  }
  /** Meldet sich beim Anbieter ab, wenn es dort eine Anmeldung gibt. */
  async #leave(ai: AiAccess): Promise<void> {
    if (ai.provider === 'local') return;
    try { await this.#lasting(ai)?.leave(ai.key); } catch (error) {
      if (error instanceof SignedOut) return;
      this.#message = `Hier habe ich deine Anmeldung bei ${providerOf(ai.provider).name} gelöscht. Dort konnte ich mich nicht abmelden. Trenn den Belegritter dort bitte in den Einstellungen.`;
      this.#tools.changed();
    }
  }
  get #local() { return this.#tools.local ?? { choices: () => localChoices(usualServers), withRoom }; }

  /** Vergisst Wahl und Schlüssel auf diesem Rechner. Auch eine Arbeit, die gerade läuft, fragt danach nichts mehr. */
  async disconnect(): Promise<AssistantSetup> {
    this.#mayChange();
    this.#asked++;
    this.#signingIn?.stop.abort();
    this.#valid.abort(new Error(off));
    const before = this.#using?.ai;
    this.#using = undefined;
    await this.#keep(undefined);
    if (before) void this.#leave(before);
    return this.setup;
  }

  get prompt(): Prompt { return { text: this.#tools.prompts.own ?? usualPrompt, usual: usualPrompt }; }
  /** Gilt ab der nächsten Nachricht. Wer den mitgelieferten unverändert speichert, bekommt auch dessen nächste Fassung. */
  instruct(text: string): Prompt {
    this.#tools.prompts.own = text === '' || text === usualPrompt ? undefined : text;
    return this.prompt;
  }

  requests(before?: number): SentRow[] { const { requests } = this.#tools; return requests.list(before).map((r) => ({ ...r, gist: gistOf(requests.sent(r.id) ?? '') })); }
  sent(id: number): string {
    const text = this.#tools.requests.sent(id);
    if (text === undefined) throw new Refused('unknownRequest', 'Diese Anfrage steht nicht mehr im Protokoll.');
    return legible(text);
  }

  #mayChange(): void { if (this.#tools.fixed) throw new Refused('aiFixed', 'Der Schlüssel kommt aus der Umgebung, in der Belegritter gestartet wurde. Hier lässt er sich nicht ändern.'); }

  #use(ai: AiAccess): void {
    const { requests, today, build, changed } = this.#tools, choice = ++this.#choice, local = ai.provider === 'local', { model } = nameOf(ai);
    this.#valid.abort(new Error(off));
    const { signal } = this.#valid = new AbortController();
    const ledger = (purpose: string): Ledger => { let before: string[] = []; return {
      signal,
      key: () => (choice === this.#choice ? this.#fresh() : Promise.reject(new Error(off))),
      begin: (messages) => {
        const using = this.#using?.ai;
        if (!using || choice !== this.#choice) throw new Error(off);
        // Was auf dem Rechner bleibt, kostet nichts und steht nicht unter dem, was gesendet wurde.
        if (local) return 0;
        const spent = requests.spentOn(today());
        if (spent >= (this.#allowed.day === today() ? this.#allowed.until : runawayMicros)) throw new LimitReached(`Ich habe den Assistenten angehalten: Heute hat er schon etwa ${Math.round(spent / 1_000_000)} Dollar gekostet, das ist ungewöhnlich viel. Woran er gearbeitet hat, steht in der Übersicht unter „Was gesendet wurde“.`);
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
      const lasting = ai?.provider === 'chatgpt' ? this.#lasting(ai) : undefined;
      if (ai?.provider === 'chatgpt' && lasting) await keep(this.#tools.access, 'openai', lasting.known(ai.key));
    } catch (error) {
      // Zum Vergessen gab es ohne Speicher nichts. Ließ sich ein gespeicherter Schlüssel nicht löschen, muss der Nutzer das wissen.
      if (ai) this.#message = explain(error);
      else if (await this.#tools.access.read().then((a) => a?.ai !== undefined, () => true)) throw error;
    } finally { this.#tools.changed(); }
  }
}
