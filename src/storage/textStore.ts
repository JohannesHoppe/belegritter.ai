import type { DatabaseSync } from 'node:sqlite';
import type { Receipt } from '../core/decide.ts';
import { mainMigrations, openDatabase } from './database.ts';

const key = (fileIds: string[]) => JSON.stringify([...fileIds].sort());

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
    this.#db.prepare('DELETE FROM readings WHERE voucher_id = ? AND files <> ?').run(voucherId, key(fileIds));
  }

  /** Was ein KI-Anbieter auf dem Beleg gelesen hat. */
  reading(voucherId: string): Omit<Receipt, 'id'> | undefined {
    const row = this.#db.prepare('SELECT content FROM readings WHERE voucher_id = ?').get(voucherId) as { content: string } | undefined;
    return row && JSON.parse(row.content) as Omit<Receipt, 'id'>;
  }

  putReading(voucherId: string, fileIds: string[], reading: Omit<Receipt, 'id'>): void {
    this.#db.prepare('INSERT OR REPLACE INTO readings VALUES (?, ?, ?)').run(voucherId, key(fileIds), JSON.stringify(reading));
  }

  close(): void { this.#db.close(); }
}
