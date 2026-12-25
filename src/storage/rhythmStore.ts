import type { DatabaseSync } from 'node:sqlite';
import { mainMigrations, openDatabase } from './database.ts';

/** Wann Belegritter zuletzt von sich aus tätig war. Übersteht einen Neustart, damit er Versäumtes nachholt und nichts zweimal meldet. */
export class RhythmStore {
  readonly #db: DatabaseSync;

  constructor(path: string) { this.#db = openDatabase(path, mainMigrations); }

  get lastRound(): string | undefined { return this.#read().last_round ?? undefined; }
  beginRound(at: string): void { this.#db.prepare('UPDATE rhythm SET last_round = ?').run(at); }
  get lastReport(): { at: string; text: string } | undefined {
    const { last_report: at, report: text } = this.#read();
    return at === null ? undefined : { at, text: text ?? '' };
  }
  reported(at: string, text: string): void { this.#db.prepare('UPDATE rhythm SET last_report = ?, report = ?').run(at, text); }
  close(): void { this.#db.close(); }

  #read() { return this.#db.prepare('SELECT * FROM rhythm').get() as { last_round: string | null; last_report: string | null; report: string | null }; }
}
