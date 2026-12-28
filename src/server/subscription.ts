import { randomUUID } from 'node:crypto';
import { licenseFacts, licenseState, licenseText, mustAsk, storedLicense, tellingOf, type License, type LicenseState } from '../core/license.ts';
import type { OwnStore } from '../storage/ownStore.ts';

/** Die Adresse der eigenen Auskunft (`abo/worker.ts`). Nur sie kennt den geheimen Schlüssel von Stripe. Ohne Adresse gibt es kein Abo, keinen Hinweis und keine Sperre. */
export type Shop = string;
export const shopFrom = ({ BELEGRITTER_ABO: shop }: NodeJS.ProcessEnv): Shop | undefined => shop || undefined;

/** Testzeit und Abo. Gezählt wird auf diesem Rechner. Hinaus geht nur die zufällige Nummer der Installation. */
export class Subscription {
  readonly #store: Pick<OwnStore, 'own'>;
  readonly #shop: Shop | undefined;
  readonly #today: () => string;
  readonly #fetch: typeof fetch;

  constructor({ store, shop, today, fetch: get = fetch }: { store: Pick<OwnStore, 'own'>; shop: Shop | undefined; today: () => string; fetch?: typeof fetch }) {
    this.#store = store; this.#shop = shop; this.#today = today; this.#fetch = get;
  }

  /** Mit dem ersten Aufruf beginnt die Testzeit. */
  get state(): LicenseState | undefined { return this.#shop ? licenseState(this.#license(), this.#today()) : undefined; }

  /** Ohne Abo und nach der Testzeit arbeitet er nicht mehr. */
  get over(): string | undefined { return this.state?.kind === 'over' ? licenseText(this.state) : undefined; }
  get facts(): string | undefined { return this.state && `${licenseFacts(this.state)} Rechnungen und Kündigung: ${this.#address('verwalten')}`; }

  /** Der Hinweis über der Seite, mit den Bezahlseiten für genau diese Installation. */
  get notice(): { text: string; over: boolean; month: string; year: string; ordered: boolean } | undefined {
    const state = this.state, text = state && licenseText(state);
    if (!this.#shop || !state || !text) return undefined;
    const { id, ordered } = this.#license();
    return { text, over: state.kind === 'over', month: this.#address('monat', id), year: this.#address('jahr', id), ordered: ordered === true };
  }

  /** Der Nutzer hat die Bezahlseite geöffnet. */
  ordered(): void { if (this.#shop) this.#keep({ ...this.#license(), ordered: true }); }

  /** Was er im Gespräch dazu sagt: eine Woche vorher, am letzten Tag und danach, je einmal. */
  news(): string | undefined {
    const state = this.state, telling = state && tellingOf(state), license = this.#license();
    if (!state || !telling || telling === license.told) return undefined;
    this.#keep({ ...license, told: telling });
    return licenseText(state);
  }

  /** Fragt nur, wenn der Nutzer bestellt hat und der bezahlte Zeitraum abgelaufen oder noch unbekannt ist. */
  async refresh(): Promise<void> {
    const license = this.#license();
    if (!this.#shop || !mustAsk(license, this.#today())) return;
    const failed = (cause: unknown): never => { throw new Error('Ich konnte gerade nicht nachsehen, ob dein Abo bezahlt ist. Ich versuche es später noch einmal.', { cause }); };
    // Ohne diesen Satz hieße es, Lexware sei nicht erreichbar.
    const answer = await this.#fetch(this.#address('stand', license.id), { signal: AbortSignal.timeout(10_000) }).catch(failed);
    if (!answer.ok) failed(answer.status);
    const { paidUntil } = await answer.json() as { paidUntil?: unknown };
    if (typeof paidUntil === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(paidUntil)) this.#keep({ ...this.#license(), paidUntil });
  }

  #address(page: string, id?: string): string {
    const url = new URL(page, this.#shop);
    if (id) url.searchParams.set('id', id);
    return url.href;
  }
  #license(): License {
    const known = storedLicense(this.#store.own);
    if (known) return known;
    const fresh: License = { id: randomUUID(), startedOn: this.#today() };
    if (this.#shop) this.#keep(fresh);
    return fresh;
  }
  #keep(license: License): void { this.#store.own = JSON.stringify(license); }
}
