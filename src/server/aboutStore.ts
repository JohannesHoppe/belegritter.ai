import { z } from 'zod';
import { sensitiveWork, tradeNames, trades, type About } from '../knowledge/trades.ts';
import type { OwnStore } from '../storage/ownStore.ts';
import type { BusinessInfo } from './protocol.ts';

/** Eine Betriebsart, die es in dieser Fassung nicht gibt, zählt nicht. Die Worte des Nutzers bleiben. */
const kept = z.object({ trades: z.array(z.string()).transform((names) => tradeNames.filter((name) => names.includes(name))), text: z.string() });

/** Was der Nutzer über seinen Betrieb gesagt hat. Es bleibt auf diesem Rechner und geht nur mit dem Gespräch an sein Modell. */
export class AboutStore {
  readonly #store: Pick<OwnStore, 'own'>;
  constructor(store: Pick<OwnStore, 'own'>) { this.#store = store; }

  get now(): About {
    const { own } = this.#store;
    return own === undefined ? { trades: [], text: '' } : kept.parse(JSON.parse(own));
  }

  /** Ob er mit besonders heiklen Daten arbeitet, etwa mit Patienten. */
  get sensitive(): boolean { return sensitiveWork(this.now); }
  get info(): BusinessInfo { return { ...this.now, choices: tradeNames.map((id) => ({ id, name: trades[id].name })) }; }
  /** Gilt ab der nächsten Nachricht. */
  tell(about: About): BusinessInfo {
    this.#store.own = about.trades.length === 0 && about.text === '' ? undefined : JSON.stringify(about);
    return this.info;
  }
}
