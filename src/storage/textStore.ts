import type { DatabaseSync } from 'node:sqlite';
import { mainMigrations, openDatabase } from './database.ts';

/** Der gelesene Text jedes Belegs, damit keiner zweimal durch die Texterkennung muss. Gespeichert wird der Text und nicht das Ergebnis: Wird die Auswertung besser, gilt sie auch für alte Belege. */
export class TextStore {
  readonly #db: DatabaseSync;

  constructor(path: string) { this.#db = openDatabase(path, mainMigrations); }

  get(voucherId: string, fileId: string): string | undefined {
    return (this.#db.prepare('SELECT text FROM texts WHERE voucher_id = ? AND file_id = ?').get(voucherId, fileId) as { text: string } | undefined)?.text;
  }

  ofVoucher(voucherId: string): string | undefined {
    const rows = this.#db.prepare('SELECT text FROM texts WHERE voucher_id = ? ORDER BY rowid').all(voucherId) as { text: string }[];
    return rows.length === 0 ? undefined : rows.map((r) => r.text).join('\n');
  }

  put(voucherId: string, fileId: string, text: string): void {
    this.#db.prepare('INSERT OR IGNORE INTO texts VALUES (?, ?, ?)').run(voucherId, fileId, text);
  }

  /** Vergisst die Texte von Dateien, die nicht mehr am Beleg hängen. Sonst mischten sich alte und neue Angaben. */
  keepOnly(voucherId: string, fileIds: string[]): void {
    this.#db.prepare('DELETE FROM texts WHERE voucher_id = ? AND file_id NOT IN (SELECT value FROM json_each(?))').run(voucherId, JSON.stringify(fileIds));
  }

  close(): void { this.#db.close(); }
}
