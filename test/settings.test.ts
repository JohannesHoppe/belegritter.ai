import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultProfileDir, parseSettings } from '../src/settings.ts';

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
