import type { DatabaseSync } from 'node:sqlite';
import type { Decision, Receipt, Share } from '../core/decide.ts';
import { mainMigrations, openDatabase } from './database.ts';

export interface OpenQuestion { id: number; askedAt: string; receipt: Receipt; decision: Decision }
export type Answer =
  | { kind: 'book'; shares: Share[]; device: Device }
  /** Der Nutzer kümmert sich selbst in Lexware darum. Mit `finished` ist nichts mehr zu tun, etwa weil der Beleg doppelt da ist oder die Kanzlei ihn gebucht hat. */
  | { kind: 'leave'; device: Device; finished?: true };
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
      // Bei voller Festplatte hat SQLite schon selbst zurückgerollt.
      if (this.#db.isTransaction) this.#db.exec('ROLLBACK');
      throw error;
    }
    return this.open().find((q) => q.receipt.id === receipt.id)!;
  }

  /** Der Nutzer wollte sich um genau diesen Stand des Belegs selbst kümmern. */
  wasLeft(receipt: Receipt): boolean {
    const row = this.#db.prepare("SELECT json_extract(content, '$.receipt') AS receipt, json_extract(answer, '$.kind') AS kind FROM questions WHERE receipt_id = ? AND answer IS NOT NULL ORDER BY id DESC LIMIT 1").get(receipt.id) as { receipt: string; kind: string } | undefined;
    return row?.kind === 'leave' && row.receipt === JSON.stringify(receipt);
  }

  /** Belege, um die sich der Nutzer zuletzt selbst kümmern wollte. */
  left(): { id: number; receipt: Receipt; doubts: string[]; finished: boolean }[] {
    return (this.#db.prepare(`SELECT id, content, json_extract(answer, '$.finished') AS finished FROM questions
      WHERE id IN (SELECT MAX(id) FROM questions GROUP BY receipt_id) AND json_extract(answer, '$.kind') = 'leave' ORDER BY id`).all() as { id: number; content: string; finished: number | null }[])
      .map((row) => { const { receipt, decision } = JSON.parse(row.content) as Pick<OpenQuestion, 'receipt' | 'decision'>; return { id: row.id, receipt, doubts: decision.questions.map((q) => q.message), finished: row.finished === 1 }; });
  }

  open(): OpenQuestion[] {
    return (this.#db.prepare('SELECT id, asked_at, content FROM questions WHERE closed_at IS NULL ORDER BY id').all() as { id: number; asked_at: string; content: string }[])
      .map((row) => ({ id: row.id, askedAt: row.asked_at, ...JSON.parse(row.content) as Pick<OpenQuestion, 'receipt' | 'decision'> }));
  }

  /** Belege, die auf eine Antwort warten oder um die sich der Nutzer selbst kümmern wollte. */
  unsettled(): Receipt[] {
    return (this.#db.prepare(`SELECT json_extract(content, '$.receipt') AS receipt FROM questions
      WHERE id IN (SELECT MAX(id) FROM questions GROUP BY receipt_id) AND (closed_at IS NULL OR json_extract(answer, '$.kind') = 'leave') ORDER BY id`).all() as { receipt: string }[])
      .map((row) => JSON.parse(row.receipt) as Receipt);
  }

  /** Der Beleg ist erledigt, etwa inzwischen gebucht. */
  drop(receiptId: string): void {
    this.#db.prepare('UPDATE questions SET closed_at = ? WHERE receipt_id = ? AND closed_at IS NULL').run(this.#now().toISOString(), receiptId);
  }

  /** `false` heißt: schon beantwortet oder überholt. Dann darf die Antwort nichts auslösen. */
  answer(id: number, answer: Answer): boolean {
    const { changes } = this.#db.prepare('UPDATE questions SET closed_at = ?, answer = ? WHERE id = ? AND closed_at IS NULL').run(this.#now().toISOString(), JSON.stringify(answer), id);
    return changes === 1;
  }

  /** Der Nutzer hat inzwischen erledigt, worum er sich selbst kümmern wollte. */
  finish(id: number): boolean {
    const { changes } = this.#db.prepare(`UPDATE questions SET answer = json_set(answer, '$.finished', json('true'))
      WHERE id = ? AND json_extract(answer, '$.kind') = 'leave' AND id = (SELECT MAX(id) FROM questions AS q WHERE q.receipt_id = questions.receipt_id)`).run(id);
    return changes === 1;
  }

  /** Holt eine Frage zurück, um die sich der Nutzer selbst kümmern wollte. Gab es zu dem Beleg seither eine neuere, gilt die. */
  reopen(id: number): boolean {
    const { changes } = this.#db.prepare(`UPDATE questions SET closed_at = NULL, answer = NULL
      WHERE id = ? AND json_extract(answer, '$.kind') = 'leave' AND id = (SELECT MAX(id) FROM questions AS q WHERE q.receipt_id = questions.receipt_id)`).run(id);
    return changes === 1;
  }

  close(): void { this.#db.close(); }
}
