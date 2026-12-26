import type { DatabaseSync } from 'node:sqlite';
import { mainMigrations, openDatabase } from './database.ts';

/** Der Startprompt, den der Nutzer selbst geschrieben hat. Ohne eigenen gilt der mitgelieferte, auch in seiner nächsten Fassung. */
export class PromptStore {
  readonly #db: DatabaseSync;

  constructor(path: string) { this.#db = openDatabase(path, mainMigrations); }

  get own(): string | undefined { return (this.#db.prepare('SELECT text FROM prompt').get() as { text: string } | undefined)?.text; }
  set own(text: string | undefined) {
    if (text === undefined) this.#db.exec('DELETE FROM prompt');
    else this.#db.prepare('INSERT INTO prompt VALUES (1, ?) ON CONFLICT (one) DO UPDATE SET text = excluded.text').run(text);
  }
  close(): void { this.#db.close(); }
}
