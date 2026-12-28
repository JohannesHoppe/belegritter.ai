import type { DatabaseSync } from 'node:sqlite';
import { mainMigrations, openDatabase } from './database.ts';

/** Eine Anfrage an einen KI-Anbieter. `cost` sind millionstel Dollar und fehlt, solange keine Antwort kam. */
export interface SentRequest { id: number; at: string; host: string; model: string; purpose: string; cost?: number }

/** Länger braucht der Nutzer den Wortlaut nicht, und die Datenbank soll nicht endlos wachsen. */
const keptDays = 30;
const pageSize = 100;

/** Das Protokoll auf dem Rechner: was wann an welchen KI-Anbieter ging und was es gekostet hat. */
export class RequestStore {
  readonly #db: DatabaseSync;
  readonly #now: () => Date;

  constructor(path: string, now: () => Date = () => new Date()) {
    this.#now = now;
    this.#db = openDatabase(path, mainMigrations);
    // Auch wer keinen Anbieter mehr nutzt, soll hier nichts Altes finden.
    this.#forget();
  }

  #forget(): void { this.#db.prepare('DELETE FROM requests WHERE at < ?').run(new Date(this.#now().getTime() - keptDays * 86_400_000).toISOString()); }

  /** Steht da, bevor etwas hinausgeht. So fehlt auch eine Anfrage nicht, auf die nie eine Antwort kam. */
  begin(day: string, { host, model, purpose, sent }: { host: string; model: string; purpose: string; sent: string }): number {
    this.#forget();
    return Number(this.#db.prepare('INSERT INTO requests (at, day, host, model, purpose, sent) VALUES (?, ?, ?, ?, ?, ?)').run(this.#now().toISOString(), day, host, model, purpose, sent).lastInsertRowid);
  }
  /** Wiederholt der Rechner eine Anfrage nach einem Ausfall, kostet nur die beantwortete. */
  finish(id: number, cost: number): void { this.#db.prepare('UPDATE requests SET cost = ? WHERE id = ?').run(cost, id); }
  spentOn(day: string): number { return (this.#db.prepare('SELECT COALESCE(SUM(cost), 0) AS spent FROM requests WHERE day = ?').get(day) as { spent: number }).spent; }
  /** Die neueste zuerst, höchstens `pageSize`. `before` ist die Nummer, vor der es weitergeht. */
  list(before = Number.MAX_SAFE_INTEGER): SentRequest[] {
    const rows = this.#db.prepare('SELECT id, at, host, model, purpose, cost FROM requests WHERE id < ? ORDER BY id DESC LIMIT ?').all(before, pageSize) as unknown as (Omit<SentRequest, 'cost'> & { cost: number | null })[];
    return rows.map(({ cost, ...r }) => ({ ...r, ...(cost === null ? {} : { cost }) }));
  }
  sent(id: number): string | undefined { return (this.#db.prepare('SELECT sent FROM requests WHERE id = ?').get(id) as { sent: string } | undefined)?.sent; }
  close(): void { this.#db.close(); }
}
