import type { DatabaseSync } from 'node:sqlite';
import type { Decision, Receipt, Share } from '../core/decide.ts';
import { mainMigrations, openDatabase } from './database.ts';

export interface OpenQuestion { id: number; askedAt: string; receipt: Receipt; decision: Decision }
export type Answer =
  | { kind: 'book'; shares: Share[]; device: Device }
  /** Der Nutzer kümmert sich selbst in Lexware darum. */
  | { kind: 'leave'; device: Device };
export type Device = 'desktop' | 'handy';

/** Offene Rückfragen. Je Beleg gibt es höchstens eine, und jede wird höchstens einmal beantwortet. */
export class QuestionStore {
  readonly #db: DatabaseSync;
  readonly #now: () => Date;

  constructor(path: string, now: () => Date = () => new Date()) {
    this.#now = now;
    this.#db = openDatabase(path, mainMigrations);
  }

  /** Fragt nach einem Beleg. Hat sich an ihm oder am Vorschlag etwas geändert, ist die alte Frage überholt und lässt sich nicht mehr beantworten. */
  ask(receipt: Receipt, decision: Decision): OpenQuestion {
    if (decision.questions.length === 0) throw new Error('Ohne Zweifel gibt es keine Rückfrage.');
    const content = JSON.stringify({ receipt, decision });
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      const open = this.#db.prepare('SELECT id, content FROM questions WHERE receipt_id = ? AND closed_at IS NULL').get(receipt.id) as { id: number; content: string } | undefined;
      if (open?.content !== content) {
        const now = this.#now().toISOString();
        if (open) this.#db.prepare('UPDATE questions SET closed_at = ? WHERE id = ?').run(now, open.id);
        this.#db.prepare('INSERT INTO questions (receipt_id, asked_at, content) VALUES (?, ?, ?)').run(receipt.id, now, content);
      }
      this.#db.exec('COMMIT');
    } catch (error) {
      this.#db.exec('ROLLBACK');
      throw error;
    }
    return this.open().find((q) => q.receipt.id === receipt.id)!;
  }

  open(): OpenQuestion[] {
    return (this.#db.prepare('SELECT id, asked_at, content FROM questions WHERE closed_at IS NULL ORDER BY id').all() as { id: number; asked_at: string; content: string }[])
      .map((row) => ({ id: row.id, askedAt: row.asked_at, ...JSON.parse(row.content) as Pick<OpenQuestion, 'receipt' | 'decision'> }));
  }

  /** `false` heißt: schon beantwortet oder überholt. Dann darf die Antwort nichts auslösen. */
  answer(id: number, answer: Answer): boolean {
    const { changes } = this.#db.prepare('UPDATE questions SET closed_at = ?, answer = ? WHERE id = ? AND closed_at IS NULL').run(this.#now().toISOString(), JSON.stringify(answer), id);
    return changes === 1;
  }

  close(): void { this.#db.close(); }
}
