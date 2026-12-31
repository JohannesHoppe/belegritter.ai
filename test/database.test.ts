import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { mainMigrations, openDatabase } from '../src/storage/database.ts';
import { logMigrations } from '../src/storage/logbook.ts';
import { NoteStore } from '../src/storage/noteStore.ts';
import { OwnStore } from '../src/storage/ownStore.ts';
import { PaperStore } from '../src/storage/paperStore.ts';

/** Eine Prüfsumme je Umbau, in fester Reihenfolge. Ein neuer Umbau bekommt eine neue Prüfsumme am Ende. Eine vorhandene ändert sich nie: Datenbanken merken sich nur, wie viele Umbauten sie hinter sich haben, und ließen einen eingeschobenen aus. */
const sums = {
  main: [
    '08aa3618bc611e48', '4311506e6d69afdc', '38bad11f82566386', '82b9bef468b0e0ef', 'ca9f6652704a911c', '8e83061fe5bca199',
    '6f3bdb0c38faa001', '4031de497e375ae4', 'c00c5d4aab424517', '59ad30e1fb9fd07b', 'b0703a95f5d5e850', '9b62eccf0373f696',
    '546d3e48aec41586', '2e006f6b553a1f9b', 'd8ff18b22c6de8d6', 'd7977b7e54e61524', '76309b333c638bf4', '43bb9b816942b8a6',
    'a6077ed3100be6ef', 'f34cbbc868a8dfcf', '2a4f0dacf2997ede', '43cf291c61ecf60b', 'fd4cd265060dbf25', '535ece53991ad139',
    '02f69c3e690f649c', '100eb27ca8ed0bca', '0d6d350664e99e5e', '33ac1bf839c98816',
  ],
  log: [
    'ba9c1dbbd1f039a2',
  ],
};

const sum = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16);
/** Die Umbauten in der festgehaltenen Reihenfolge. Aus der heutigen Liste gebaut, fiele eine vertauschte nicht auf. */
const settled = (all: string[], known: string[]) => known.map((one) => all.find((m) => sum(m) === one) ?? assert.fail(`Der Umbau ${one} fehlt oder wurde geändert.`));

test('Umbauten der Datenbanken bleiben, wie sie sind, und neue kommen nur ans Ende', () => {
  assert.deepEqual(mainMigrations.map(sum), sums.main);
  assert.deepEqual(logMigrations.map(sum), sums.log);
});

test('eine Datenbank von jedem früheren Stand lässt sich öffnen und hat danach denselben Aufbau wie eine neue', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'belegritter-stand-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const [name, all, known] of [['main', mainMigrations, settled(mainMigrations, sums.main)], ['log', logMigrations, settled(logMigrations, sums.log)]] as const) {
    const shape = (path: string) => {
      const db = openDatabase(path, all);
      try { return db.prepare('SELECT type, name, sql FROM sqlite_master ORDER BY type, name').all().map((row) => ({ ...row })); } finally { db.close(); }
    };
    const fresh = shape(':memory:');
    for (let old = 1; old < all.length; old++) {
      const path = join(dir, `${name}-${old}.db`);
      openDatabase(path, known.slice(0, old)).close();
      assert.deepEqual(shape(path), fresh, `${name}, Stand ${old}`);
    }
  }
});

test('eine Datenbank vom Stand 26 behält ihren Merkzettel und bekommt die Tabellen für Steuertermine und Bescheide', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'belegritter-stand-')), path = join(dir, 'belegritter.db'), open: { close(): void }[] = [];
  // Erst schließen, dann löschen, denn Windows löscht keine offene Datei.
  t.after(() => { for (const store of open) store.close(); return rm(dir, { recursive: true, force: true }); });
  const old = openDatabase(path, settled(mainMigrations, sums.main).slice(0, 26));
  old.prepare('INSERT INTO notes (at, text) VALUES (?, ?)').run('2026-12-30T10:00:00Z', 'Fensterputzer kommt freitags');
  old.close();

  const notes = new NoteStore(path), taxes = new OwnStore(path, 'taxes'), papers = new PaperStore(path);
  open.push(notes, taxes, papers);
  assert.deepEqual(notes.list().map((n) => n.text), ['Fensterputzer kommt freitags']);
  assert.equal(taxes.own, undefined);
  assert.equal(papers.has('income', '2027'), false);
});
