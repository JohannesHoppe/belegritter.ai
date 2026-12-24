import type { DatabaseSync } from 'node:sqlite';
import { mainMigrations, openDatabase } from './database.ts';

export interface Note { id: number; at: string; text: string }

/** Der Merkzettel: was der Nutzer sich merken lässt und was keine Regel ist. Gelöscht heißt hier wirklich weg. */
export class NoteStore {
  readonly #db: DatabaseSync;
  readonly #now: () => Date;

  constructor(path: string, now: () => Date = () => new Date()) {
    this.#now = now;
    this.#db = openDatabase(path, mainMigrations);
  }

  /** Dasselbe steht nur einmal darauf. */
  add(text: string): void { this.#db.prepare('INSERT OR IGNORE INTO notes (at, text) VALUES (?, ?)').run(this.#now().toISOString(), text); }
  /** Der neueste zuerst. */
  list(): Note[] { return (this.#db.prepare('SELECT id, at, text FROM notes ORDER BY id DESC').all() as unknown as Note[]).map((n) => ({ ...n })); }
  remove(id: number): void { this.#db.prepare('DELETE FROM notes WHERE id = ?').run(id); }
  close(): void { this.#db.close(); }
}
