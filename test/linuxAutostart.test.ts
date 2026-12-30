import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { linuxAutostart } from '../desktop/linuxAutostart.ts';

test('trägt sich unter Linux für den Start beim Anmelden ein und wieder aus', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'belegritter-autostart-')), env = { XDG_CONFIG_HOME: home }, file = join(home, 'autostart', 'belegritter.desktop');
  t.after(() => rm(home, { recursive: true, force: true }));
  await linuxAutostart(false, '/opt/Belegritter.AppImage', [], env);
  assert.equal(existsSync(file), false);
  await linuxAutostart(true, '/opt/Meine Programme/100 % $1.AppImage', ['--ohne-fenster'], env);
  assert.match(readFileSync(file, 'utf8'), /^\[Desktop Entry\]\nType=Application\n/);
  assert.ok(readFileSync(file, 'utf8').includes('\nExec="/opt/Meine Programme/100 %% \\\\$1.AppImage" --ohne-fenster\n'));
  await linuxAutostart(false, '/opt/Belegritter.AppImage', [], env);
  assert.equal(existsSync(file), false);
});
