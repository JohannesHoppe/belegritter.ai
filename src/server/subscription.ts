import { randomUUID } from 'node:crypto';
import { licenseFacts, licenseState, licenseText, mustAsk, storedLicense, tellingOf, type License, type LicenseState } from '../core/license.ts';
import type { OwnStore } from '../storage/ownStore.ts';

/** Wo verkauft wird. Ohne diese Angabe gibt es kein Abo, keinen Hinweis und keine Sperre. */
export interface Shop {
  /** Die Bezahlseite von Stripe. */
  checkout: string;
  /** Die eigene Auskunft. Sie kennt den geheimen Schlüssel von Stripe und antwortet nur mit `{"paidUntil": "JJJJ-MM-TT"}` oder `{}`. */
  status: string;
}

/** Beide Adressen gehören zusammen. Fehlt eine, wird nicht verkauft. */
export function shopFrom({ BELEGRITTER_BEZAHLSEITE: checkout, BELEGRITTER_ABO_AUSKUNFT: status }: NodeJS.ProcessEnv): Shop | undefined {
  return checkout && status ? { checkout, status } : undefined;
}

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
  get state(): LicenseState | undefined { return this.#shop && licenseState(this.#license(), this.#today()); }

  /** Ohne Abo und nach der Testzeit arbeitet er nicht mehr. */
  get over(): string | undefined { return this.state?.kind === 'over' ? licenseText(this.state) : undefined; }
  get facts(): string | undefined { return this.state && licenseFacts(this.state); }

  /** Der Hinweis über der Seite, mit der Bezahlseite für genau diese Installation. */
  get notice(): { text: string; over: boolean; url: string; ordered: boolean } | undefined {
    const state = this.state, text = state && licenseText(state);
    if (!this.#shop || !state || !text) return undefined;
    const { id, ordered } = this.#license(), url = new URL(this.#shop.checkout);
    url.searchParams.set('client_reference_id', id);
    return { text, over: state.kind === 'over', url: url.href, ordered: ordered === true };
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
    const url = new URL(this.#shop.status);
    url.searchParams.set('id', license.id);
    const answer = await this.#fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!answer.ok) throw new Error('Ich konnte gerade nicht nachsehen, ob dein Abo bezahlt ist. Ich versuche es später noch einmal.');
    const { paidUntil } = await answer.json() as { paidUntil?: unknown };
    if (typeof paidUntil === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(paidUntil)) this.#keep({ ...this.#license(), paidUntil });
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
