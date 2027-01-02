import type { DatabaseSync } from 'node:sqlite';
import { mainMigrations, openDatabase } from './database.ts';

/** Was der Nutzer zu einer Zahlung gesagt hat. `settled`: Jemand anders hat sie gebucht, etwa die Kanzlei. */
export interface Remark { text: string; settled: boolean }

/** Notizen zu Zahlungen. Lexware kennt so etwas nicht, deshalb stehen sie nur auf diesem Rechner. */
export class RemarkStore {
  readonly #db: DatabaseSync;
  readonly #now: () => Date;

  constructor(path: string, now: () => Date = () => new Date()) {
    this.#now = now;
    this.#db = openDatabase(path, mainMigrations);
  }

  put(transactionId: string, { text, settled }: Remark): void {
    this.#db.prepare('INSERT INTO remarks (transaction_id, at, text, settled) VALUES (?, ?, ?, ?) ON CONFLICT (transaction_id) DO UPDATE SET at = excluded.at, text = excluded.text, settled = excluded.settled').run(transactionId, this.#now().toISOString(), text, settled ? 1 : 0);
  }
  all(): Map<string, Remark> {
    const rows = this.#db.prepare('SELECT transaction_id, text, settled FROM remarks').all() as { transaction_id: string; text: string; settled: number }[];
    return new Map(rows.map((r) => [r.transaction_id, { text: r.text, settled: r.settled === 1 }]));
  }
  remove(transactionId: string): boolean { return this.#db.prepare('DELETE FROM remarks WHERE transaction_id = ?').run(transactionId).changes > 0; }
  close(): void { this.#db.close(); }
}
