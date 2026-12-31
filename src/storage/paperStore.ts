import type { DatabaseSync } from 'node:sqlite';
import type { PlannedTax } from '../core/taxPlan.ts';
import { mainMigrations, openDatabase } from './database.ts';

export interface Paper { type: string; bytes: Uint8Array<ArrayBuffer> }

/** Hebt den Steuerbescheid auf, damit der Nutzer ihn für vier Raten nur einmal abgeben muss. Je Steuer und Jahr gilt der letzte. */
export class PaperStore {
  readonly #db: DatabaseSync;
  constructor(path: string) { this.#db = openDatabase(path, mainMigrations); }

  of(tax: PlannedTax, year: string): Paper | undefined {
    const row = this.#db.prepare('SELECT type, file FROM tax_papers WHERE tax = ? AND year = ?').get(tax, year) as { type: string; file: Uint8Array } | undefined;
    return row && { type: row.type, bytes: new Uint8Array(row.file) };
  }
  has(tax: PlannedTax, year: string): boolean { return this.#db.prepare('SELECT 1 FROM tax_papers WHERE tax = ? AND year = ?').get(tax, year) !== undefined; }
  put(tax: PlannedTax, year: string, { type, bytes }: Paper): void {
    this.#db.prepare('INSERT INTO tax_papers VALUES (?, ?, ?, ?) ON CONFLICT (tax, year) DO UPDATE SET type = excluded.type, file = excluded.file').run(tax, year, type, bytes);
  }
  remove(tax: PlannedTax, year: string): void { this.#db.prepare('DELETE FROM tax_papers WHERE tax = ? AND year = ?').run(tax, year); }
  close(): void { this.#db.close(); }
}
