import { dayOf } from '../core/day.ts';
import { qrCode } from '../core/qr.ts';
import { explain } from '../core/words.ts';
import { newPhoneAccess, PhoneHost, type Local, type PhoneAccess } from '../remote/host.ts';
import { keep, type AccessStore } from './connection.ts';
import type { PhoneSetup } from './protocol.ts';
import { Refused } from './workbench.ts';

/** Zwei getrennte Adressen: Der Vermittler (`vermittler/server.ts`) reicht nur weiter, die Oberfläche für das Handy (`scripts/phoneApp.ts`) kommt von woanders. */
export interface PhoneAddresses { relay: string; app: string }
/** Ohne beide Adressen gibt es den Zugang vom Handy nicht. */
export const phoneAddresses = ({ BELEGRITTER_VERMITTLER: relay, BELEGRITTER_HANDY: app }: NodeJS.ProcessEnv): PhoneAddresses | undefined => relay && app ? { relay, app } : undefined;

const stillPaired = (names: string[]) => `Noch nicht gestrichen: ${names.join(', ')}. Der Zugang ist gesperrt, solange der Belegritter läuft. Nach einem Neustart wäre er wieder offen. Bitte noch einmal streichen.`;

/** Der Zugang vom Handy. Aus, bis der Nutzer ein Handy koppelt; bis dahin spricht Belegritter nicht mit dem Vermittler. */
export class Phones {
  readonly #tools: { addresses: PhoneAddresses | undefined; access: AccessStore; changed: () => void; today?: () => string; retryMs?: number };
  #local: Local | undefined; #host: PhoneHost | undefined;

  constructor(tools: { addresses: PhoneAddresses | undefined; access: AccessStore; changed: () => void; today?: () => string; retryMs?: number }) { this.#tools = tools; }

  get setup(): PhoneSetup { return this.#tools.addresses ? this.#now : { state: 'unavailable' }; }

  get #now(): Extract<PhoneSetup, { online: boolean }> {
    return { state: this.#host ? 'on' : 'off', online: this.#host?.online ?? false, phones: this.#host?.phones.map(({ shared, ...rest }) => ({ id: shared, ...rest })) ?? [], ...(this.#host?.asking ? { asking: this.#host.asking } : {}), ...(this.#host?.unsaved.length ? { message: stillPaired(this.#host.unsaved) } : {}) };
  }

  /** Beim Start: verbinden, falls schon ein Handy gekoppelt ist. */
  async open(local: Local): Promise<void> {
    this.#local = local;
    if (!this.#tools.addresses) return;
    // Lässt sich der Speicher nicht lesen, sagt das schon die Verbindung zu Lexware.
    const access = await this.#tools.access.read().then((a) => a?.phones, () => undefined);
    if (access?.phones.length && !this.#host) this.#start(this.#tools.addresses.relay, access);
  }

  /** Zeigt einen neuen QR-Code. */
  async pair(): Promise<PhoneSetup> {
    if (!this.#tools.addresses) return this.setup;
    const host = this.#host ?? this.#start(this.#tools.addresses.relay, await newPhoneAccess());
    const url = `${new URL(this.#tools.addresses.app).href}#${host.pair()}`;
    return { ...this.#now, code: { url, rows: qrCode(url).map((row) => row.map(Number).join('')) } };
  }

  /** Beide Geräte zeigen dieselbe Zahl, das Handy darf herein. */
  async confirm(number: string): Promise<PhoneSetup> {
    if (this.#host?.asking?.number !== number) throw new Refused('phone', 'Das Handy wartet nicht mehr. Lass dir bitte einen neuen QR-Code zeigen.');
    try { await this.#host.confirm(number); } catch (error) {
      if (this.#host?.phones.length === 0) this.close();
      throw new Refused('phone', `Das Handy ist nicht gekoppelt, weil sich das nicht speichern ließ. ${explain(error)}`);
    }
    return this.setup;
  }

  /** Abgelehnt oder abgebrochen. Danach braucht es einen neuen QR-Code. */
  async cancel(): Promise<PhoneSetup> {
    this.#host?.cancel();
    if (this.#host?.phones.length === 0) this.close();
    return this.setup;
  }

  async remove(id: string): Promise<PhoneSetup> {
    try { await this.#host?.remove(id); } catch (error) { throw new Refused('phone', `Das Streichen ließ sich nicht speichern. ${explain(error)}`); }
    if (this.#host?.phones.length === 0) this.close();
    this.#tools.changed();
    return this.setup;
  }

  close(): void { this.#host?.close(); this.#host = undefined; }

  #start(relay: string, access: PhoneAccess): PhoneHost {
    const host = this.#host = new PhoneHost({
      relay, access, today: this.#tools.today ?? (() => dayOf()), ...(this.#tools.retryMs === undefined ? {} : { retryMs: this.#tools.retryMs }),
      local: (request) => this.#local!(request),
      keep: (next) => keep(this.#tools.access, 'phones', next.phones.length ? next : undefined),
      changed: this.#tools.changed,
    });
    void host.run();
    return host;
  }
}
