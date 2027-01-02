import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { dropDamaged } from '../src/documents/ocr/loadModels.ts';
import { testFolder } from './fixtures/testFolder.ts';

test('ein beschädigtes Modell gilt danach als fehlend, ein heiles bleibt', async (t) => {
  const directory = await testFolder(t);
  const files = ['heil', 'kaputt'].map((file) => ({ file, url: 'https://example.com/', sha256: createHash('sha256').update('inhalt').digest('hex'), bytes: 6 }));
  await writeFile(join(directory, 'heil'), 'inhalt');
  await writeFile(join(directory, 'kaputt'), 'inhalz');
  assert.equal(await dropDamaged(directory, files), true);
  assert.deepEqual(await readdir(directory), ['heil']);
  assert.equal(await dropDamaged(directory, files.slice(0, 1)), false);
});
