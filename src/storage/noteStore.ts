import type { DatabaseSync } from 'node:sqlite';
import { isProposal, muteText, type Proposal } from '../core/muted.ts';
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
  /** Diese Vorschläge will der Nutzer nicht. */
  muted(): Proposal[] { return this.#db.prepare('SELECT mutes FROM notes WHERE mutes IS NOT NULL').all().map((r) => r['mutes']).filter(isProposal); }
  /** Stellt Vorschläge ab oder wieder an. Es steht als Zeile auf dem Merkzettel. */
  mute(what: Proposal, off: boolean): void {
    this.#db.prepare('DELETE FROM notes WHERE mutes = ?').run(what);
    if (off) this.#db.prepare('INSERT OR REPLACE INTO notes (at, text, mutes) VALUES (?, ?, ?)').run(this.#now().toISOString(), muteText(what), what);
  }
  remove(id: number): void { this.#db.prepare('DELETE FROM notes WHERE id = ?').run(id); }
  close(): void { this.#db.close(); }
}
