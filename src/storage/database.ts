import { readdirSync, rmSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/** Verbietet Ändern, Löschen und Ersetzen. `INSERT OR REPLACE` löst in SQLite keinen DELETE-Trigger aus, deshalb der dritte. */
export const appendOnly = (table: string, key: string[], what: string) => `
  CREATE TRIGGER ${table}_no_update BEFORE UPDATE ON ${table} BEGIN SELECT RAISE(ABORT, '${what} sind unveränderlich'); END;
  CREATE TRIGGER ${table}_no_delete BEFORE DELETE ON ${table} BEGIN SELECT RAISE(ABORT, '${what} sind unveränderlich'); END;
  ${noReplace(table, key, what)}`;

const noReplace = (table: string, key: string[], what: string) => `
  CREATE TRIGGER ${table}_no_replace BEFORE INSERT ON ${table}
  WHEN EXISTS (SELECT 1 FROM ${table} WHERE ${key.map((k) => `${k} = NEW.${k}`).join(' AND ')}) BEGIN SELECT RAISE(ABORT, '${what} sind unveränderlich'); END;`;

/** Regeln, Rückfragen, gelesene Belegtexte, das Gespräch, der Merkzettel, die Freigabe zum Arbeiten, der Betrieb, dem das alles gehört, und der Takt. Eine ausgelieferte Migration wird nie geändert, Neues kommt hinten an. */
export const mainMigrations = [`
  CREATE TABLE rule_versions (
    rule_id INTEGER NOT NULL, version INTEGER NOT NULL, created_at TEXT NOT NULL,
    content TEXT, -- NULL heißt gelöscht
    PRIMARY KEY (rule_id, version)
  ) STRICT;
  CREATE TRIGGER rule_versions_no_update BEFORE UPDATE ON rule_versions BEGIN SELECT RAISE(ABORT, 'Regelversionen sind unveränderlich'); END;
  CREATE TRIGGER rule_versions_no_delete BEFORE DELETE ON rule_versions BEGIN SELECT RAISE(ABORT, 'Regelversionen sind unveränderlich'); END;
  CREATE TABLE declined_suggestions (key TEXT PRIMARY KEY, declined_at TEXT NOT NULL) STRICT;
`, `
  ${noReplace('rule_versions', ['rule_id', 'version'], 'Regelversionen')}
  CREATE TABLE questions (
    id INTEGER PRIMARY KEY, receipt_id TEXT NOT NULL, asked_at TEXT NOT NULL, content TEXT NOT NULL,
    closed_at TEXT, answer TEXT -- geschlossen ohne Antwort heißt überholt
  ) STRICT;
  CREATE UNIQUE INDEX one_open_question ON questions (receipt_id) WHERE closed_at IS NULL;
`, `
  CREATE TABLE texts (voucher_id TEXT NOT NULL, file_id TEXT NOT NULL, text TEXT NOT NULL, PRIMARY KEY (voucher_id, file_id)) STRICT;
`, `
  CREATE TABLE chat (
    id INTEGER PRIMARY KEY, at TEXT NOT NULL, content TEXT NOT NULL,
    words TEXT NOT NULL, -- alles Lesbare in Kleinbuchstaben, für die Suche
    state TEXT, task TEXT -- worauf ein Ja wartet
  ) STRICT;
`, `
  CREATE TABLE notes (id INTEGER PRIMARY KEY, at TEXT NOT NULL, text TEXT NOT NULL UNIQUE) STRICT;
`, `
  CREATE TABLE permissions (organization_id TEXT PRIMARY KEY, at TEXT NOT NULL) STRICT; -- Betriebe, in denen Belegritter arbeiten darf
`, `
  CREATE TABLE company (one INTEGER PRIMARY KEY CHECK (one = 1), organization_id TEXT NOT NULL) STRICT; -- der Betrieb, dem alles hier gehört
`, `
  CREATE TABLE rhythm (one INTEGER PRIMARY KEY CHECK (one = 1), last_round TEXT, last_report TEXT, report TEXT) STRICT; -- wann die letzte Runde begann und was die letzte Kurzmeldung sagte
  INSERT INTO rhythm (one) VALUES (1);
`, `
  CREATE TABLE tax_number (one INTEGER PRIMARY KEY CHECK (one = 1), number TEXT NOT NULL) STRICT; -- die eigene Steuernummer, für den Verwendungszweck
`, `
  CREATE TABLE mail_searches (transaction_id TEXT PRIMARY KEY, at TEXT NOT NULL, result TEXT NOT NULL) STRICT; -- wozu das Postfach schon durchsucht ist
`, `
  CREATE TABLE follow_ups (id INTEGER PRIMARY KEY, at TEXT NOT NULL, day TEXT NOT NULL, text TEXT NOT NULL, UNIQUE (day, text)) STRICT; -- worauf Belegritter an einem Tag von sich aus zurückkommt
`, `
  CREATE TABLE nudges (key TEXT PRIMARY KEY, day TEXT) STRICT; -- wonach Belegritter von sich aus schon gefragt hat. Ohne Tag gab es nichts zu fragen
`, `
  CREATE TABLE requests (id INTEGER PRIMARY KEY, at TEXT NOT NULL, day TEXT NOT NULL, host TEXT NOT NULL, model TEXT NOT NULL, purpose TEXT NOT NULL, sent TEXT NOT NULL, cost INTEGER) STRICT; -- was an einen KI-Anbieter ging. Kosten in millionstel Dollar
`, `
  CREATE TABLE readings (voucher_id TEXT PRIMARY KEY, files TEXT NOT NULL, content TEXT NOT NULL) STRICT; -- was ein KI-Anbieter mit dem Ja des Nutzers auf einem Beleg gelesen hat
`, `
  CREATE TABLE prompt (one INTEGER PRIMARY KEY CHECK (one = 1), text TEXT NOT NULL) STRICT; -- der eigene Startprompt. Ohne Zeile gilt der mitgelieferte
`, `
  CREATE TABLE inbox_folder (one INTEGER PRIMARY KEY CHECK (one = 1), text TEXT NOT NULL) STRICT; -- der Belegordner, den der Nutzer gewählt hat. Ohne Zeile gilt der übliche
`, `
  ALTER TABLE chat ADD COLUMN goes_on INTEGER NOT NULL DEFAULT 0; -- nach der Antwort macht der Assistent weiter
  CREATE TABLE rounds (after INTEGER PRIMARY KEY, steps TEXT NOT NULL, shown TEXT NOT NULL) STRICT; -- was der Assistent nach dieser Nachricht nachsah und tat, und welche Nachrichten dabei entstanden
`, `
  CREATE TABLE plan (one INTEGER PRIMARY KEY CHECK (one = 1), day TEXT NOT NULL, said TEXT NOT NULL, steps TEXT NOT NULL) STRICT; -- der mehrteilige Auftrag, an dem der Assistent gerade ist
`, `
  CREATE TABLE business (one INTEGER PRIMARY KEY CHECK (one = 1), text TEXT NOT NULL) STRICT; -- Betriebsarten und die eigene Beschreibung des Betriebs als JSON
`, `
  CREATE TABLE lexware_facts (one INTEGER PRIMARY KEY CHECK (one = 1), text TEXT NOT NULL) STRICT; -- was in den Einstellungen von Lexware über den Betrieb steht, mit dem Tag, an dem es gelesen wurde, als JSON
`, `
  CREATE TABLE lexware_tariff (one INTEGER PRIMARY KEY CHECK (one = 1), text TEXT NOT NULL) STRICT; -- welche Version von Lexware Office gebucht ist, mit dem Tag, an dem es gelesen wurde, als JSON
`, `
  CREATE TABLE license (one INTEGER PRIMARY KEY CHECK (one = 1), text TEXT NOT NULL) STRICT; -- Beginn der Testzeit, Nummer der Installation und der letzte bezahlte Tag, als JSON
`, `
  CREATE TABLE people (name TEXT PRIMARY KEY, also TEXT NOT NULL) STRICT; -- Personen aus dem Gespräch, deren Namen an keinen KI-Anbieter gehen, mit ihren Kurzformen als JSON
`, `
  CREATE TABLE port (one INTEGER PRIMARY KEY CHECK (one = 1), text TEXT NOT NULL) STRICT; -- unter welcher Nummer die Oberfläche zuletzt zu erreichen war
`, `
  CREATE TABLE voucher_shares (id TEXT PRIMARY KEY, updated TEXT NOT NULL, shares TEXT NOT NULL) STRICT;
`, `
  ALTER TABLE notes ADD COLUMN mutes TEXT; -- was der Belegritter wegen dieser Zeile nicht mehr von sich aus vorschlägt
`, `
  CREATE TABLE tax_plan (one INTEGER PRIMARY KEY CHECK (one = 1), text TEXT NOT NULL) STRICT; -- Vorauszahlungen laut Bescheid und wer die Voranmeldung abgibt, als JSON
`, `
  CREATE TABLE tax_papers (tax TEXT NOT NULL, year TEXT NOT NULL, type TEXT NOT NULL, file BLOB NOT NULL, PRIMARY KEY (tax, year)) STRICT; -- der Steuerbescheid, der in Lexware an die Belege der Vorauszahlungen kommt
`, `
  CREATE TABLE voucher_taxes (id TEXT PRIMARY KEY, updated TEXT NOT NULL, cents INTEGER NOT NULL) STRICT; -- Umsatzsteuer gebuchter Belege, gültig bis zur nächsten Änderung in Lexware
`, `
  CREATE TABLE remarks (transaction_id TEXT PRIMARY KEY, at TEXT NOT NULL, text TEXT NOT NULL, settled INTEGER NOT NULL) STRICT; -- was der Nutzer zu einer Zahlung gesagt hat, und ob jemand anders sie gebucht hat
`];

/** Öffnet eine Datenbank und bringt sie auf den neuesten Stand. Scheitert das, bleibt die alte Fassung unverändert. Vor jeder Änderung am Aufbau entsteht daneben eine Kopie, die nach 30 Tagen verschwindet, denn auch darin steht, was an die KI ging. */
export function openDatabase(path: string, migrations: string[]): DatabaseSync {
  const db = new DatabaseSync(path, { timeout: 5000 });
  const version = () => (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
  try {
    const old = version();
    if (path !== ':memory:' && old > 0 && old < migrations.length) {
      const copy = `${path}.stand-${old}`;
      rmSync(copy, { force: true });
      db.prepare('VACUUM INTO ?').run(copy);
    }
    if (path !== ':memory:') removeOldCopies(path);
    db.exec('BEGIN IMMEDIATE');
    const user_version = version();
    if (user_version > migrations.length) throw new Error('Deine Daten stammen von einer neueren Fassung des Belegritters. Lade bitte die neueste herunter.');
    for (const migration of migrations.slice(user_version)) db.exec(migration);
    db.exec(`PRAGMA user_version = ${migrations.length}; COMMIT`);
    return db;
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK');
    db.close();
    throw error;
  }
}

function removeOldCopies(path: string): void {
  const folder = dirname(path), before = Date.now() - 30 * 86_400_000;
  for (const name of readdirSync(folder)) {
    if (!name.startsWith(`${basename(path)}.stand-`)) continue;
    const copy = join(folder, name);
    if (statSync(copy).mtimeMs < before) rmSync(copy, { force: true });
  }
}
