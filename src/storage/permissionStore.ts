import type { DatabaseSync } from 'node:sqlite';
import { mainMigrations, openDatabase } from './database.ts';

/** Umgeschaltet wird nur in der Anwendung, wo der Betrieb beim Namen genannt und nachgefragt wird. */
export function checkMayWrite(path: string, organizationId: string): void {
  const permissions = new PermissionStore(path);
  try {
    if (!permissions.mayWork(organizationId)) throw new Error('Ich stehe auf „Nur ansehen“ und ändere nichts in Lexware. Umschalten kannst du in der Anwendung, oben im Band.');
  } finally { permissions.close(); }
}

/** Wem die Daten gehören und in welchen Betrieben Belegritter arbeiten darf. Alle anderen sieht er nur an. Die Kennung vergibt Lexware, ein Firmenname kann doppelt vorkommen. */
export class PermissionStore {
  readonly #db: DatabaseSync;
  readonly #now: () => Date;

  constructor(path: string, now: () => Date = () => new Date()) {
    this.#now = now;
    this.#db = openDatabase(path, mainMigrations);
  }

  mayWork(organizationId: string): boolean { return this.#db.prepare('SELECT 1 FROM permissions WHERE organization_id = ?').get(organizationId) !== undefined; }
  set(organizationId: string, work: boolean): void {
    if (work) this.#db.prepare('INSERT OR IGNORE INTO permissions (organization_id, at) VALUES (?, ?)').run(organizationId, this.#now().toISOString());
    else this.#db.prepare('DELETE FROM permissions WHERE organization_id = ?').run(organizationId);
  }
  /** Der Betrieb, dem Regeln, Rückfragen und Logbuch gehören. Er steht fest, sobald die erste Verbindung gelungen ist. */
  get owner(): string | undefined { return (this.#db.prepare('SELECT organization_id FROM company').get() as { organization_id: string } | undefined)?.organization_id; }
  own(organizationId: string): void { this.#db.prepare('INSERT OR IGNORE INTO company VALUES (1, ?)').run(organizationId); }
  /** Die Steuernummer des Betriebs, für Überweisungen ans Finanzamt. */
  get taxNumber(): string | undefined { return (this.#db.prepare('SELECT number FROM tax_number').get() as { number: string } | undefined)?.number; }
  set taxNumber(number: string) { this.#db.prepare('INSERT INTO tax_number VALUES (1, ?) ON CONFLICT (one) DO UPDATE SET number = excluded.number').run(number); }
  close(): void { this.#db.close(); }
}
