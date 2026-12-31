import type { DatabaseSync } from 'node:sqlite';
import { mainMigrations, openDatabase } from './database.ts';

const tables = { prompt: 'prompt', inbox: 'inbox_folder', business: 'business', company: 'lexware_facts', tariff: 'lexware_tariff', license: 'license', port: 'port', taxes: 'tax_plan' } as const;

/** Was der Nutzer anders haben will als mitgeliefert: der Startprompt (`prompt`) oder der Belegordner (`inbox`), dazu was er über seinen Betrieb sagt (`business`) was Lexware darüber weiß (`company`) und welche Version von Lexware Office gebucht ist (`tariff`), wie es um Testzeit und Abo steht (`license`), und unter welcher Nummer die Oberfläche zuletzt zu erreichen war (`port`). Ohne eigene Angabe gilt das Mitgelieferte, auch in seiner nächsten Fassung. */
export class OwnStore {
  readonly #db: DatabaseSync;
  readonly #table: string;

  constructor(path: string, what: keyof typeof tables) { this.#db = openDatabase(path, mainMigrations); this.#table = tables[what]; }

  get own(): string | undefined { return (this.#db.prepare(`SELECT text FROM ${this.#table}`).get() as { text: string } | undefined)?.text; }
  set own(text: string | undefined) {
    if (text === undefined) this.#db.exec(`DELETE FROM ${this.#table}`);
    else this.#db.prepare(`INSERT INTO ${this.#table} VALUES (1, ?) ON CONFLICT (one) DO UPDATE SET text = excluded.text`).run(text);
  }
  close(): void { this.#db.close(); }
}
