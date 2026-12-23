import { DatabaseSync } from 'node:sqlite';
import type { CatalogEntry } from '../core/catalog.ts';
import type { Suggestion } from '../core/learn.ts';
import { checkRule, plain, type BookRule, type Rule } from '../core/rules.ts';

export interface StoredRule { id: number; version: number; rule: Rule }

const migrations = [`
  CREATE TABLE rule_versions (
    rule_id INTEGER NOT NULL, version INTEGER NOT NULL, created_at TEXT NOT NULL,
    content TEXT, -- NULL heißt gelöscht
    PRIMARY KEY (rule_id, version)
  ) STRICT;
  CREATE TRIGGER rule_versions_no_update BEFORE UPDATE ON rule_versions BEGIN SELECT RAISE(ABORT, 'Regelversionen sind unveränderlich'); END;
  CREATE TRIGGER rule_versions_no_delete BEFORE DELETE ON rule_versions BEGIN SELECT RAISE(ABORT, 'Regelversionen sind unveränderlich'); END;
  CREATE TABLE declined_suggestions (key TEXT PRIMARY KEY, declined_at TEXT NOT NULL) STRICT;
`];

/** Regeln in der Datenbank. Jede Änderung ist eine neue Version, damit das Logbuch später den damaligen Wortlaut zeigen kann. */
export class RuleStore {
  readonly #db: DatabaseSync;
  readonly #now: () => Date;

  constructor(path: string, now: () => Date = () => new Date()) {
    this.#now = now;
    this.#db = new DatabaseSync(path);
    const { user_version } = this.#db.prepare('PRAGMA user_version').get() as { user_version: number };
    if (user_version > migrations.length) {
      this.#db.close();
      throw new Error('Die Datenbank stammt von einer neueren Version von Belegritter.');
    }
    for (let i = user_version; i < migrations.length; i++) {
      this.#db.exec(`BEGIN IMMEDIATE; ${migrations[i]} PRAGMA user_version = ${i + 1}; COMMIT`);
    }
  }

  list(): StoredRule[] {
    return (this.#db.prepare(`
      SELECT rule_id, version, content FROM rule_versions v
      WHERE version = (SELECT MAX(version) FROM rule_versions WHERE rule_id = v.rule_id) AND content IS NOT NULL ORDER BY rule_id`)
      .all() as { rule_id: number; version: number; content: string }[])
      .map((row) => ({ id: row.rule_id, version: row.version, rule: checkRule(JSON.parse(row.content)) }));
  }

  /** Übernimmt beim allerersten Start die mitgelieferten Regeln. Was der Nutzer später löscht, kommt nicht zurück. */
  installDefaults(entries: CatalogEntry[]): void {
    if (this.#db.prepare('SELECT 1 FROM rule_versions LIMIT 1').get() !== undefined) return;
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      for (const entry of entries) if (entry.state === 'on') this.add(entry.rule);
      this.#db.exec('COMMIT');
    } catch (error) {
      this.#db.exec('ROLLBACK');
      throw error;
    }
  }

  add(rule: Rule): StoredRule {
    const { id } = this.#db.prepare('SELECT COALESCE(MAX(rule_id), 0) + 1 AS id FROM rule_versions').get() as { id: number };
    return this.#write(id, 1, rule);
  }

  /** `version` ist die Fassung, die der Nutzer gesehen hat. Hat sich die Regel seitdem geändert, scheitert der Aufruf. */
  change(id: number, version: number, rule: Rule): StoredRule {
    this.#mustBeCurrent(id, version);
    return this.#write(id, version + 1, rule);
  }

  remove(id: number, version: number): void {
    this.#mustBeCurrent(id, version);
    this.#insert(id, version + 1, null);
  }

  /** Der Wortlaut einer früheren Fassung, auch von gelöschten Regeln. */
  atVersion(id: number, version: number): Rule | undefined {
    const row = this.#db.prepare('SELECT content FROM rule_versions WHERE rule_id = ? AND version = ?').get(id, version) as { content: string | null } | undefined;
    return row?.content ? checkRule(JSON.parse(row.content)) : undefined;
  }

  /** Was der Nutzer abgelehnt hat, wird ihm nicht wieder angeboten. */
  decline(suggestion: Suggestion): void {
    this.#db.prepare('INSERT OR IGNORE INTO declined_suggestions VALUES (?, ?)').run(key(suggestion.rule), this.#now().toISOString());
  }

  withoutDeclined(suggestions: Suggestion[]): Suggestion[] {
    const known = this.#db.prepare('SELECT 1 FROM declined_suggestions WHERE key = ?');
    return suggestions.filter((s) => known.get(key(s.rule)) === undefined);
  }

  /** Eine vollständige, in sich stimmige Kopie in einer Datei. Eine vorhandene Datei wird nicht überschrieben. */
  backup(path: string): void {
    this.#db.prepare('VACUUM INTO ?').run(path);
  }

  close(): void { this.#db.close(); }

  #mustBeCurrent(id: number, version: number): void {
    const current = this.list().find((r) => r.id === id);
    if (!current) throw new Error('Diese Regel gibt es nicht.');
    if (current.version !== version) throw new Error('Die Regel wurde inzwischen geändert.');
  }

  #write(id: number, version: number, rule: Rule): StoredRule {
    const checked = checkRule(rule);
    this.#insert(id, version, JSON.stringify(checked));
    return { id, version, rule: checked };
  }

  #insert(id: number, version: number, content: string | null): void {
    this.#db.prepare('INSERT INTO rule_versions VALUES (?, ?, ?, ?)').run(id, version, this.#now().toISOString(), content);
  }
}

const key = (rule: BookRule) => JSON.stringify([rule.when.suppliers?.map(plain), plain(rule.category)]);
