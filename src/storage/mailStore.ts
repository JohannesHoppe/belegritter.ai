import type { DatabaseSync } from 'node:sqlite';
import { mainMigrations, openDatabase } from './database.ts';

/** Wie die Suche im Postfach zu einer Abbuchung ausging. */
export type MailResult = ({ did: 'found'; file: string } | { did: 'unsure'; names: string[]; unread?: string[] } | { did: 'nothing'; /** Anhänge, die sich nicht öffnen ließen. */ unread?: string[] }) & { /** Das Kundenportal. Fehlt es, war es das Postfach. */ portal?: string };

/** Merkt sich, wozu das Postfach schon durchsucht ist, damit nicht jede Runde dasselbe sucht. */
export class MailStore {
  readonly #db: DatabaseSync;

  constructor(path: string) { this.#db = openDatabase(path, mainMigrations); }

  put(transactionId: string, at: string, result: MailResult): void {
    this.#db.prepare('INSERT INTO mail_searches (transaction_id, at, result) VALUES (?, ?, ?) ON CONFLICT (transaction_id) DO UPDATE SET at = excluded.at, result = excluded.result').run(transactionId, at, JSON.stringify(result));
  }
  all(): Map<string, { at: string; result: MailResult }> {
    const rows = this.#db.prepare('SELECT * FROM mail_searches').all() as { transaction_id: string; at: string; result: string }[];
    return new Map(rows.map((r) => [r.transaction_id, { at: r.at, result: JSON.parse(r.result) as MailResult }]));
  }
  /** Ein anderes Postfach enthält vielleicht, was im alten fehlte. */
  clear(): void { this.#db.exec('DELETE FROM mail_searches'); }
  close(): void { this.#db.close(); }
}
