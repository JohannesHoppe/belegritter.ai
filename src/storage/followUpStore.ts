import type { DatabaseSync } from 'node:sqlite';
import { mainMigrations, openDatabase } from './database.ts';

export interface FollowUp { id: number; /** `JJJJ-MM-TT` */ day: string; text: string }

/** Wiedervorlagen: Worauf Belegritter an einem bestimmten Tag von sich aus zurückkommt. Was dran war, ist weg und steht im Gespräch. */
export class FollowUpStore {
  readonly #db: DatabaseSync;
  readonly #now: () => Date;

  constructor(path: string, now: () => Date = () => new Date()) {
    this.#now = now;
    this.#db = openDatabase(path, mainMigrations);
  }

  add(day: string, text: string): void { this.#db.prepare('INSERT OR IGNORE INTO follow_ups (at, day, text) VALUES (?, ?, ?)').run(this.#now().toISOString(), day, text); }
  /** Die nächste zuerst. */
  list(): FollowUp[] { return (this.#db.prepare('SELECT id, day, text FROM follow_ups ORDER BY day, id').all() as unknown as FollowUp[]).map((f) => ({ ...f })); }
  remove(id: number): boolean { return this.#db.prepare('DELETE FROM follow_ups WHERE id = ?').run(id).changes > 0; }
  close(): void { this.#db.close(); }
}
