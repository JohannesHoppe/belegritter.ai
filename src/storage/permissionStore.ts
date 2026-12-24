import type { DatabaseSync } from 'node:sqlite';
import { mainMigrations, openDatabase } from './database.ts';

/** In welchen Betrieben Belegritter arbeiten darf. Alle anderen sieht er nur an. Die Kennung vergibt Lexware, ein Firmenname kann doppelt vorkommen. */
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
  close(): void { this.#db.close(); }
}
