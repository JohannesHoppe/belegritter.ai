import type { DatabaseSync } from 'node:sqlite';
import { mainMigrations, openDatabase } from './database.ts';

/** Was in Lexware an einem gebuchten Beleg steht, je Kategorie ein Betrag mit Umsatzsteuer. */
export interface CategoryShare { categoryId: string; cents: number }

/** Merkt sich die Kategorien gebuchter Belege. Lexware nennt sie nur einzeln, und ein ganzes Jahr dauert so mehrere Minuten. Gültig, bis sich der Beleg dort ändert. */
export class ShareStore {
  readonly #db: DatabaseSync;
  constructor(path: string) { this.#db = openDatabase(path, mainMigrations); }

  of(id: string, updated: string): CategoryShare[] | undefined {
    const row = this.#db.prepare('SELECT shares FROM voucher_shares WHERE id = ? AND updated = ?').get(id, updated) as { shares: string } | undefined;
    return row && (JSON.parse(row.shares) as CategoryShare[]);
  }
  put(id: string, updated: string, shares: CategoryShare[]): void {
    this.#db.prepare('INSERT INTO voucher_shares VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET updated = excluded.updated, shares = excluded.shares').run(id, updated, JSON.stringify(shares));
  }
  /** Nach einer eigenen Änderung: Die Belegliste nennt noch bis zu einer Minute den alten Stand. */
  forget(id: string): void { this.#db.prepare('DELETE FROM voucher_shares WHERE id = ?').run(id); }
  close(): void { this.#db.close(); }
}
