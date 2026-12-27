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
  /** Ob er das schon gefragt oder verworfen hat. */
  nudged(key: string): boolean { return this.#db.prepare('SELECT 1 FROM nudges WHERE key = ?').get(key) !== undefined; }
  nudgedOn(day: string): boolean { return this.#db.prepare("SELECT 1 FROM nudges WHERE day = ? AND key NOT LIKE 'hinweis:%'").get(day) !== undefined; }
  /** Ohne Tag: Es gab dazu nichts zu fragen. */
  nudge(key: string, day?: string): void { this.#db.prepare('INSERT OR REPLACE INTO nudges (key, day) VALUES (?, ?)').run(key, day ?? null); }
  /** Hinweise und Fragen zählen getrennt, sonst käme bei vielen offenen Rechnungen nie ein Hinweis. */
  hinted(key: string): boolean { return this.nudged(`hinweis:${key}`); }
  hintedOn(day: string): boolean { return this.#db.prepare("SELECT 1 FROM nudges WHERE day = ? AND key LIKE 'hinweis:%'").get(day) !== undefined; }
  hint(key: string, day: string): void { this.nudge(`hinweis:${key}`, day); }
  close(): void { this.#db.close(); }

  #read() { return this.#db.prepare('SELECT * FROM rhythm').get() as { last_round: string | null; last_report: string | null; report: string | null }; }
}
