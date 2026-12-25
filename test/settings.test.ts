import assert from 'node:assert/strict';
import { dirname, sep } from 'node:path';
import { test } from 'node:test';
import { defaultDatabasePath, defaultLogbookPath, defaultModelDir, defaultProfileDir, parseSettings, recordingDir, storagePaths } from '../src/settings.ts';

test('der Browser ist ohne Angabe sichtbar', () => {
  assert.equal(parseSettings([]).visible, true);
  assert.equal(parseSettings(['--sichtbar']).visible, true);
  assert.equal(parseSettings(['--unsichtbar']).visible, false);
});

test('unbekannte und widersprüchliche Optionen werden abgelehnt', () => {
  assert.throws(() => parseSettings(['--unsichtba']), /Unbekannte Option/);
  assert.throws(() => parseSettings(['--sichtbar', '--unsichtbar']), /nicht beides/);
});

test('das Profil liegt außerhalb des Repos', () => {
  for (const platform of ['darwin', 'win32', 'linux']) {
    assert.ok(!defaultProfileDir(platform, {}).startsWith(process.cwd()));
  }
});

test('das Testkonto hat ein eigenes Profil', () => {
  const real = parseSettings([]).profileDir;
  const trial = parseSettings(['--testkonto']).profileDir;
  assert.notEqual(trial, real);
  assert.ok(!trial.startsWith(real + sep));
});

test('Regeln und Logbuch des Testkontos liegen in eigenen Dateien', () => {
  const real = storagePaths(false, {}), trial = storagePaths(true, {});
  assert.notEqual(trial.database, real.database);
  assert.notEqual(trial.logbook, real.logbook);
  assert.equal(storagePaths(true, { BELEGRITTER_LOGBUCH: 'eigenes.db' }).logbook, 'eigenes.db');
});

test('alles Private liegt im Datenordner des Nutzers, auch der Mitschnitt, und der ist fürs Testkonto ein eigener', () => {
  const folder = dirname(defaultProfileDir(process.platform, {}));
  assert.ok(!(folder + sep).startsWith(process.cwd() + sep));
  for (const path of [defaultDatabasePath(process.platform, {}), defaultLogbookPath(process.platform, {}), defaultModelDir(process.platform, {}), recordingDir(false, {}), recordingDir(true, {})]) assert.equal(dirname(path), folder, path);
  assert.notEqual(recordingDir(true, {}), recordingDir(false, {}));
  assert.equal(recordingDir(true, { BELEGRITTER_MITSCHNITT: 'eigener' }), 'eigener');
});
