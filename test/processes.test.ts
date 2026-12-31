import assert from 'node:assert/strict';
import { test } from 'node:test';
import { busiest } from './fixtures/processes.ts';

test('nennt die beschäftigtsten Prozesse nur mit Namen und Zahlen, unseren Server immer', () => {
  const others = Array.from({ length: 8 }, (_, i) => `  ${i + 10}  ${i + 5}.4 ${(i + 1) * 102_400} /usr/bin/anderer${i}`);
  const text = busiest(['  1 812.6 204800 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ...others, '  99   0,2  51200 /usr/local/bin/node', ''].join('\n'), { 99: 'unser Server' });
  assert.match(text, /^Google Chrome 813 % 200 MB, anderer7 12 % 800 MB, /);
  assert.match(text, /, unser Server 0 % 50 MB$/);
  assert.doesNotMatch(text, /\/|anderer0/);
  assert.equal(busiest(''), 'nicht zu ermitteln');
});
