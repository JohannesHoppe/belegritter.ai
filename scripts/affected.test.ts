import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { affected } from './affected.ts';

test('findet jeden Test, den eine Änderung betrifft, auch über andere Dateien, gestartete Programme und Daten hinweg', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'belegritter-betroffen-'));
  t.after(() => { rmSync(root, { recursive: true, force: true }); });
  const files: Record<string, string> = {
    'src/tief.ts': 'export const a = 1;', 'src/mitte.ts': "export { a } from './tief.ts';", 'src/allein.ts': '', 'src/server.ts': "import './mitte.ts';", 'docs/text.md': '', 'daten/scan.json': '{}',
    'test/hilfe.ts': "spawn(join(import.meta.dirname, '..', 'src', 'server.ts'));",
    'test/direkt.test.ts': "import { a } from '../src/mitte.ts';", 'test/programm.test.ts': "import './hilfe.ts';", 'test/daten.test.ts': "const scan = read('scan.json');",
    'test/text.test.ts': "readFileSync('docs/text.md');", 'test/ordner.test.ts': "globSync('src/**/*.ts');", 'test/fremd.test.ts': "import '../src/allein.ts';",
  };
  for (const [file, text] of Object.entries(files)) { mkdirSync(dirname(join(root, file)), { recursive: true }); writeFileSync(join(root, file), text); }
  const tests = Object.keys(files).filter((file) => file.endsWith('.test.ts'));
  const hit = (...changed: string[]) => affected(changed, tests, root).map((file) => file.replace(/^test\/|\.test\.ts$/g, '')).sort();

  assert.deepEqual(hit('src/tief.ts'), ['direkt', 'ordner', 'programm']);
  assert.deepEqual(hit('daten/scan.json'), ['daten', 'ordner']);
  assert.deepEqual(hit('docs/text.md'), ['ordner', 'text']);
  assert.deepEqual(hit('test/fremd.test.ts'), ['fremd', 'ordner'], 'ein geänderter Test läuft selbst');
  assert.deepEqual(hit('src/geloescht.ts'), ['ordner']);
  rmSync(join(root, 'src/tief.ts'));
  assert.deepEqual(hit('src/tief.ts'), ['direkt', 'ordner', 'programm'], 'wer Gelöschtes noch nennt, läuft');
  assert.equal(hit('package.json').length, tests.length, 'eine neue Paketversion betrifft alles');
});
