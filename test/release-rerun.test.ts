import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';

const noMac = 'The job was not acquired by Runner of type hosted even after multiple attempts';

/** Führt das Skript mit einem nachgebauten `gh` aus und liefert, was es neu gestartet hat. */
function restarted(answers: { runs: string; compared?: string; phones?: string; jobs?: string; message?: string; refused?: string }): string {
  const directory = mkdtempSync(join(tmpdir(), 'belegritter-rerun-'));
  const log = join(directory, 'log');
  try {
    writeFileSync(log, '');
    writeFileSync(
      join(directory, 'gh'),
      `#!/bin/bash
case "$*" in
  *workflows/release.yml/runs*) printf '%s' "$FAKE_RUNS" ;;
  *workflows/reproducible.yml/runs*) printf '%s' "$FAKE_COMPARED" ;;
  *workflows/handy.yml/runs*) printf '%s' "$FAKE_PHONES" ;;
  *actions/runs/*/jobs*) printf '%s' "$FAKE_JOBS" ;;
  *annotations*) printf '%s' "$FAKE_MESSAGE" ;;
  "run rerun $FAKE_REFUSED "*) exit 1 ;;
  "run rerun"*) echo "$3" >> "$FAKE_LOG" ;;
  *) exit 1 ;;
esac
`,
    );
    chmodSync(join(directory, 'gh'), 0o755);
    execFileSync('bash', ['scripts/mac/rerun-without-runner.sh'], {
      env: {
        PATH: `${directory}${delimiter}${process.env.PATH}`,
        GITHUB_REPOSITORY: 'beispiel/beispiel',
        FAKE_LOG: log,
        FAKE_RUNS: answers.runs,
        FAKE_COMPARED: answers.compared ?? '',
        FAKE_PHONES: answers.phones ?? '',
        FAKE_JOBS: answers.jobs ?? '',
        FAKE_MESSAGE: answers.message ?? '',
        FAKE_REFUSED: answers.refused ?? 'keiner',
      },
    });
    return readFileSync(log, 'utf8').trim();
  } catch (error) {
    if (!answers.refused) throw error;
    return `gescheitert, neu gestartet: ${readFileSync(log, 'utf8').trim()}`;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test('ein Bau ohne freien Mac startet neu', () => {
  assert.equal(restarted({ runs: '11\t1\tcompleted\tfailure\tv1.0.0', jobs: '7\t0', message: noMac }), '11');
});

test('auch der Vergleichsbau startet neu, mit und ohne Bau einer Version daneben', () => {
  const compared = '21\t1\tcompleted\tfailure\tmain';
  assert.equal(restarted({ runs: '', compared, jobs: '7\t0', message: noMac }), '21');
  assert.equal(restarted({ runs: '11\t1\tcompleted\tfailure\tmain', compared, jobs: '7\t0', message: noMac }), '11\n21');
});

test('auch die Tests auf dem iPhone starten neu', () => {
  assert.equal(restarted({ runs: '', phones: '31\t1\tcompleted\tfailure\tmain', jobs: '7\t0\n8\t0', message: noMac }), '31');
});

test('jeder Zweig und jeder Tag wird einzeln betrachtet', () => {
  const runs = '11\t1\tcompleted\tfailure\tv1.0.0\n12\t3\tcompleted\tcancelled\tmain\n13\t1\tcompleted\tsuccess\tv0.9.0';
  assert.equal(restarted({ runs, jobs: '7\t0', message: noMac }), '11\n12');
});

test('ein echter Fehler bleibt stehen, auch wenn er die Meldung selbst ausgibt', () => {
  assert.equal(restarted({ runs: '11\t1\tcompleted\tfailure\tmain', jobs: '7\t42', message: noMac }), '');
});

test('von Hand abgebrochen heißt abgebrochen', () => {
  assert.equal(restarted({ runs: '11\t1\tcompleted\tcancelled\tmain', jobs: '7\t0', message: 'The run was canceled' }), '');
});

test('was noch läuft oder zu oft lief, wird nicht angefasst', () => {
  assert.equal(restarted({ runs: '11\t2\tqueued\t-\tmain', jobs: '7\t0', message: noMac }), '');
  assert.equal(restarted({ runs: '11\t50\tcompleted\tfailure\tmain', jobs: '7\t0', message: noMac }), '');
});

test('lässt sich ein Bau nicht neu starten, kommen die übrigen trotzdem dran, und der Lauf meldet es', () => {
  const runs = '11\t1\tcompleted\tfailure\tv1.0.0\n12\t1\tcompleted\tfailure\tmain';
  assert.equal(restarted({ runs, jobs: '7\t0', message: noMac, refused: '11' }), 'gescheitert, neu gestartet: 12');
});
