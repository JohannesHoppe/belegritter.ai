import { dayOf } from '../core/day.ts';
import { qrCode } from '../core/qr.ts';
import { newPhoneAccess, PhoneHost, type HostTools, type Local, type PhoneAccess } from '../remote/host.ts';
import { NoSafeStore, PhoneKeeper, type PhoneStore } from './phoneStore.ts';
import type { PhoneSetup } from './protocol.ts';
import { Refused } from './workbench.ts';

/** Zwei getrennte Adressen: Der Vermittler (`vermittler/server.ts`) reicht nur weiter, die Oberfläche für das Handy (`scripts/phoneApp.ts`) kommt von woanders. */
export interface PhoneAddresses { relay: string; app: string }
export const ourAddresses: PhoneAddresses = { relay: 'https://relay.belegritter.ai/', app: 'https://belegritter.ai/app/' };
/** Wer einen eigenen Vermittler betreibt, nennt beide Adressen. Eine allein wäre ein Versehen: Dann gibt es den Zugang nicht, statt über einen Vermittler zu laufen, den keiner gemeint hat. */
export const phoneAddresses = ({ BELEGRITTER_VERMITTLER: relay, BELEGRITTER_HANDY: app }: NodeJS.ProcessEnv): PhoneAddresses | undefined => relay && app ? { relay, app } : relay || app ? undefined : ourAddresses;

interface PhoneTools { addresses: PhoneAddresses | undefined; store: PhoneStore; changed: () => void; today?: () => string; retryMs?: number; limitMs?: number; push?: HostTools['push'] }

/** Der Zugang vom Handy. Aus, bis der Nutzer ein Handy koppelt; bis dahin spricht Belegritter nicht mit dem Vermittler. */
export class Phones {
  readonly #tools: PhoneTools; readonly #keeper: PhoneKeeper;
  #local: Local | undefined; #host: PhoneHost | undefined;
  /** Er wird gerade beendet. Koppeln geht dann nicht mehr, entfernen schon. */
  #ending = false;

  constructor(tools: PhoneTools) { this.#tools = tools; this.#keeper = new PhoneKeeper(tools.store, tools); }

  get setup(): PhoneSetup { return this.#tools.addresses ? this.#now : { state: 'unavailable' }; }

  get #now(): Extract<PhoneSetup, { online: boolean }> {
    return { state: this.#host ? 'on' : 'off', online: this.#host?.online ?? false, phones: this.#host?.phones.map(({ shared, ...rest }) => ({ id: shared, ...rest })) ?? [], ...(this.#host?.asking ? { asking: this.#host.asking } : {}) };
  }

  /** Beim Start: verbinden, falls schon ein Handy gekoppelt ist. */
  async open(local: Local): Promise<void> {
    this.#local = local;
    if (!this.#tools.addresses) return;
    // Lässt sich die Datei nicht lesen, kommt kein Handy herein, und der Nutzer koppelt neu.
    const access = await this.#keeper.read().catch(() => undefined);
    if (access?.phones.length && !this.#host && !this.#ending) this.#start(this.#tools.addresses.relay, access);
  }

  /** Zeigt einen neuen QR-Code. */
  async pair(): Promise<PhoneSetup> {
    if (!this.#tools.addresses) return this.setup;
    const fresh = this.#host ? undefined : await newPhoneAccess();
    if (this.#ending) return this.setup;
    const host = this.#host ?? this.#start(this.#tools.addresses.relay, fresh ?? await newPhoneAccess());
    const url = `${new URL(this.#tools.addresses.app).href}#${host.pair()}`;
    return { ...this.#now, code: { url, rows: qrCode(url).map((row) => row.map(Number).join('')) } };
  }

  /** Beide Geräte zeigen dieselbe Zahl, das Handy darf herein. */
  async confirm(number: string): Promise<PhoneSetup> {
    if (this.#host?.asking?.number !== number) throw new Refused('phone', 'Das Handy wartet nicht mehr. Lass dir bitte einen neuen QR-Code zeigen.');
    try { await this.#host.confirm(number); } catch (error) {
      if (this.#host?.needed === false) this.close();
      console.error('Handy nicht gekoppelt:', error instanceof Error ? error.message : '');
      throw new Refused('phone', error instanceof NoSafeStore ? 'Auf diesem Rechner lässt sich kein Handy koppeln.' : 'Das Handy konnte nicht gekoppelt werden. Versuch es bitte noch einmal.');
    }
    return this.setup;
  }

  /** Abgelehnt oder abgebrochen. Danach braucht es einen neuen QR-Code. */
  async cancel(): Promise<PhoneSetup> {
    this.#host?.cancel();
    if (this.#host?.needed === false) this.close();
    return this.setup;
  }

  /** Gelingt immer: Das Handy ist sofort draußen und bleibt es. */
  async remove(id: string): Promise<PhoneSetup> {
    this.#host?.remove(id);
    if (this.#host?.needed === false) this.close();
    this.#tools.changed();
    return this.setup;
  }

  /** Benachrichtigt die Handys. `false`: Es kam nicht an. */
  async notify(message: string): Promise<boolean> { return await this.#host?.notify(message) ?? true; }

  /** Der Rechner war im Ruhezustand. */
  reconnect(): void { this.#host?.reconnect(); }

  close(): void { this.#host?.close(); this.#host = undefined; }

  /** Vor dem Beenden: trennen und Entferntes sicher vergessen. Die Liste bleibt, denn solange die Oberfläche noch antwortet, kann der Nutzer ein Handy entfernen. Danach braucht es einen zweiten Aufruf. */
  async end(): Promise<void> { this.#ending = true; this.#host?.close(); await this.#keeper.end(); }

  #start(relay: string, access: PhoneAccess): PhoneHost {
    const host = this.#host = new PhoneHost({
      relay, access, ...(this.#tools.push ? { push: this.#tools.push } : {}), today: this.#tools.today ?? (() => dayOf()), ...(this.#tools.retryMs === undefined ? {} : { retryMs: this.#tools.retryMs }),
      local: (request) => this.#local!(request),
      keep: (next, saved, before) => this.#keeper.save(next, saved, before), forget: (rest) => { this.#keeper.forget(rest); },
      changed: this.#tools.changed,
    });
    void host.run();
    return host;
  }
}
