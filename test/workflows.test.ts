import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const folder = '.github/workflows';
const workflows = readdirSync(folder).map((name) => ({ name: name.replace('.yml', ''), text: readFileSync(join(folder, name), 'utf8').replaceAll('\r\n', '\n') }));
const jobs = workflows.flatMap(({ name, text }) =>
  text.split('\njobs:\n')[1]!.split(/^(?=  [\w-]+:\n)/m).filter((body) => /^  [\w-]+:\n/.test(body)).map((body) => ({ name: `${name}/${body.slice(2, body.indexOf(':'))}`, body })));
const job = (name: string) => jobs.find((j) => j.name === name)!.body;

test('nur die freigegebenen Jobs sehen Schlüssel: einer je Version, die Statusabfrage von Hand und die Prüfung der kostenlosen KI ihren eigenen', () => {
  const approved = jobs.filter((j) => /^    environment: release$/m.test(j.body)).map((j) => j.name).sort();
  assert.deepEqual(approved, ['notary-status/status', 'release/sign']);
  assert.deepEqual(jobs.filter((j) => j.body.includes('secrets.')).map((j) => j.name).sort(), ['free-ai/check', ...approved]);
  assert.deepEqual(job('free-ai/check').match(/secrets\.\w+/g), ['secrets.OPENROUTER_KEY']);
  // Daneben läuft nichts Fremdes, und fremde Pull Requests lösen ihn nicht aus.
  assert.doesNotMatch(workflows.find((w) => w.name === 'free-ai')!.text, /pull_request|\bnpm\b/);
  for (const { name, text } of workflows) assert.doesNotMatch(text.split('\njobs:\n')[0]!, /secrets\./, name);
});

test('neben dem Zertifikat laufen weder Pakete noch die Anwendung', () => {
  assert.doesNotMatch(job('release/sign'), /\b(npm|node|setup-node)\b/);
  const script = readFileSync('scripts/mac/package-dmg.sh', 'utf8');
  const sign = script.slice(script.indexOf('\n  sign)'), script.indexOf('\n  finish)'));
  assert.match(sign, /sign_app/);
  assert.doesNotMatch(sign, /check_start|npm/);
});

test('von Hand gestartet wird nur auf Wunsch signiert', () => {
  assert.match(job('release/sign'), /^    if: github\.ref_type == 'tag' \|\| inputs\.signed$/m);
  assert.match(job('release/release'), /^    if: github\.ref_type == 'tag'$/m);
});

test('nur die Landingpage behält das Zugriffstoken, denn sie schiebt ihren Stand auf gh-pages', () => {
  const steps = jobs.filter((j) => !j.name.startsWith('website/')).flatMap((j) => j.body.split(/\n(?=\s*- )/)).filter((step) => step.includes('uses: actions/checkout@'));
  assert.ok(steps.length > 10);
  for (const step of steps) assert.match(step, /\n\s+persist-credentials: false(\n|$)/);
});
