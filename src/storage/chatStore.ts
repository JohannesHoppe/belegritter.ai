import type { DatabaseSync } from 'node:sqlite';
import { mainMigrations, openDatabase } from './database.ts';

/** Was eine Nachricht mindestens hat. Alles Weitere bewahrt der Speicher unverändert auf. */
export interface Stored { text: string; items?: string[]; state?: string }
interface Row { id: number; at: string; content: string; state: string | null }

/** Das ganze Gespräch, das älteste zuerst. `Task` ist, was nach einem Ja geschieht, und übersteht einen Neustart. */
export class ChatStore<Message extends Stored, Task> {
  readonly #db: DatabaseSync;
  readonly #now: () => Date;

  constructor(path: string, now: () => Date = () => new Date()) {
    this.#now = now;
    this.#db = openDatabase(path, mainMigrations);
  }

  add(message: Message, task?: Task): number {
    const { state, ...content } = message;
    return Number(this.#db.prepare('INSERT INTO chat (at, content, words, state, task) VALUES (?, ?, ?, ?, ?)')
      .run(this.#now().toISOString(), JSON.stringify(content), words(message), state ?? null, task === undefined ? null : JSON.stringify(task)).lastInsertRowid);
  }

  /** Setzt an die Stelle der Ankündigung, was daraus wurde. */
  replace(id: number, message: Message): void {
    const { state, ...content } = message;
    this.#db.prepare('UPDATE chat SET content = ?, words = ?, state = ? WHERE id = ?').run(JSON.stringify(content), words(message), state ?? null, id);
  }

  remove(id: number): void { this.#db.prepare('DELETE FROM chat WHERE id = ?').run(id); }

  /** Nimmt eine Antwort genau einmal an. Ohne Ergebnis war die Nachricht schon beantwortet. */
  settle(id: number, yes: boolean): Task | undefined {
    const row = this.#db.prepare("UPDATE chat SET state = ? WHERE id = ? AND state = 'waiting' RETURNING task").get(yes ? 'accepted' : 'declined', id) as { task: string } | undefined;
    return row && JSON.parse(row.task) as Task;
  }

  /** Was nach einem Ja geschähe, solange die Frage offen ist. */
  task(id: number): Task | undefined {
    const row = this.#db.prepare("SELECT task FROM chat WHERE id = ? AND state = 'waiting'").get(id) as { task: string } | undefined;
    return row && JSON.parse(row.task) as Task;
  }

  /** Alles, was auf ein Ja oder Nein wartet, das älteste zuerst. */
  waiting(): (Message & { id: number; at: string })[] {
    const rows = this.#db.prepare("SELECT id, at, content, state FROM chat WHERE state = 'waiting' ORDER BY id").all() as unknown as Row[];
    return rows.map(({ id, at, content, state }) => ({ ...JSON.parse(content) as Message, id, at, state: state! }));
  }

  /** Nach einem Neustart läuft nichts mehr. Das soll im Gespräch auch so dastehen. */
  interruptRunning(): void { this.#db.exec("UPDATE chat SET state = 'interrupted' WHERE state = 'running'"); }

  list({ before, search = '', limit }: { before?: number; search?: string; limit: number }): (Message & { id: number; at: string })[] {
    const rows = this.#db.prepare('SELECT id, at, content, state FROM chat WHERE id < ? AND instr(words, ?) > 0 ORDER BY id DESC LIMIT ?').all(before ?? Number.MAX_SAFE_INTEGER, search.toLocaleLowerCase('de'), limit) as unknown as Row[];
    return rows.reverse().map(({ id, at, content, state }) => ({ ...JSON.parse(content) as Message, id, at, ...(state === null ? {} : { state }) }));
  }

  close(): void { this.#db.close(); }
}

const words = ({ text, items = [] }: Stored) => [text, ...items].join('\n').toLocaleLowerCase('de');
