import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { program } from './fixtures/program.ts';

const folder = '.github/workflows';
const workflows = readdirSync(folder).map((name) => ({ name: name.replace('.yml', ''), text: readFileSync(join(folder, name), 'utf8').replaceAll('\r\n', '\n') }));
const jobs = workflows.flatMap(({ name, text }) =>
  text.split('\njobs:\n')[1]!.split(/^(?=  [\w-]+:\n)/m).filter((body) => /^  [\w-]+:\n/.test(body)).map((body) => ({ name: `${name}/${body.slice(2, body.indexOf(':'))}`, body })));
const job = (name: string) => jobs.find((j) => j.name === name)!.body;

test('nur die freigegebenen Jobs sehen Schlüssel: einer je Version und die Statusabfrage von Hand', () => {
  const approved = jobs.filter((j) => /^    environment: release$/m.test(j.body)).map((j) => j.name).sort();
  assert.deepEqual(approved, ['notary-status/status', 'release/sign']);
  assert.deepEqual(jobs.filter((j) => j.body.includes('secrets.')).map((j) => j.name).sort(), approved);
  for (const { name, text } of workflows) assert.doesNotMatch(text.split('\njobs:\n')[0]!, /secrets\./, name);
});

test('neben dem Zertifikat laufen weder Pakete noch die Anwendung', () => {
  assert.doesNotMatch(job('release/sign'), /\b(npm|node|setup-node)\b/);
  const script = readFileSync('scripts/mac/package-dmg.sh', 'utf8');
  const sign = script.slice(script.indexOf('\n  sign)'), script.indexOf('\n  finish)'));
  assert.match(sign, /sign_app/);
  assert.doesNotMatch(sign, /check_start|npm/);
});

test('von Hand gestartet wird nur auf Wunsch signiert, und erst wenn alle Dateien da sind', () => {
  assert.match(job('release/sign'), /^    needs: \[build, installer\]$/m);
  assert.match(job('release/sign'), /^    if: github\.ref_type == 'tag' \|\| inputs\.signed$/m);
  assert.match(job('release/release'), /^    if: github\.ref_type == 'tag'$/m);
});

test('eine veröffentlichte Datei wird nie ersetzt', () => {
  for (const { name, text } of workflows) assert.doesNotMatch(text.replace(/^\s*#.*$/gm, ''), /--clobber|release delete|delete-asset/, name);
  assert.match(job('release/release'), /is published with other content/);
});

test('zu jeder Version gehört ihr Text', () => {
  const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
  const texts = readdirSync('docs/versionen');
  for (const name of texts) assert.match(name, /^v\d+\.\d+\.\d+\.md$/);
  if (version !== '0.0.0') assert.ok(texts.includes(`v${version}.md`), `docs/versionen/v${version}.md fehlt`);
  assert.match(job('release/release'), /--notes-file "docs\/versionen\/\$GITHUB_REF_NAME\.md"/);
});

test('nur die Landingpage behält das Zugriffstoken, denn sie schiebt ihren Stand auf gh-pages', () => {
  const steps = jobs.filter((j) => j.name !== 'website/website').flatMap((j) => j.body.split(/\n(?=\s*- )/)).filter((step) => step.includes('uses: actions/checkout@'));
  assert.ok(steps.length > 10);
  for (const step of steps) assert.match(step, /\n\s+persist-credentials: false(\n|$)/);
});

test('wer die Handy-App baut, darf nichts schreiben, und wer schreibt, baut nichts', () => {
  const website = workflows.find((w) => w.name === 'website')!.text;
  assert.match(website.split('\njobs:\n')[0]!, /^permissions:\n  contents: read\n$/m);
  assert.doesNotMatch(job('website/app'), /permissions:|: write|token/i);
  assert.match(job('website/website'), /^      contents: write$/m);
  assert.doesNotMatch(job('website/website'), /\b(npm|node|setup-node)\b/);
});

test('die Handy-App kommt aus genau einem eingetragenen Commit oder gar nicht', () => {
  assert.match(readFileSync('.github/handy-app.txt', 'utf8'), /^([0-9a-f]{40}\n)?$/);
  assert.match(job('website/app'), /git merge-base --is-ancestor "\$commit" "\$GITHUB_SHA"\n\s+git checkout --detach "\$commit"/);
});

test('der echte Schlüsselbund kommt nur beim Koppeln auf dem Mac von GitHub vor, überall sonst eine Attrappe', () => {
  const lines = workflows.flatMap(({ name, text }) => text.split('\n').filter((line) => line.includes('SCHLUESSELBUND')).map((line) => `${name}: ${line.trim()}`));
  assert.deepEqual(lines, ['release: BELEGRITTER_ECHTER_SCHLUESSELBUND=ja npm run test:koppeln']);
  const before = { ...process.env }, mock = (github: string | undefined, wish: string | undefined) => {
    for (const [name, value] of [['GITHUB_ACTIONS', github], ['BELEGRITTER_ECHTER_SCHLUESSELBUND', wish]] as const) { if (value === undefined) delete process.env[name]; else process.env[name] = value; }
    return program('ordner', [], {}, 'programm').args.includes('--use-mock-keychain');
  };
  try {
    assert.deepEqual([mock(undefined, undefined), mock('true', undefined), mock(undefined, 'ja'), mock('true', 'ja')], [true, true, true, false]);
  } finally { process.env = before; }
});
