import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

// Die Handy-App liegt unter derselben Adresse. Ein fremdes Skript auf einer dieser Seiten käme an die gekoppelten Handys.
const files = readdirSync('landing', { recursive: true, encoding: 'utf8' }).map((name) => ({ name, path: join('landing', name) }));
const read = (end: RegExp) => files.filter(({ name }) => end.test(name)).map(({ name, path }) => ({ name, text: readFileSync(path, 'utf8') }));
const policy = `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; base-uri 'none'; form-action 'none'">`;

/** Was auf einer Seite nicht erlaubt ist. */
function wrong(page: string): string[] {
  const found: string[] = [], at = page.indexOf(policy), first = page.search(/<(script|link|style)\b/i);
  if (at < 0 || (first >= 0 && at > first)) found.push('keine CSP vor dem ersten Skript');
  for (const [tag, attributes, body] of page.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script/gi)) {
    if (body!.trim() || !/\ssrc="(?!\/\/)[\w./-]+\.js"/.test(attributes!)) found.push(tag);
  }
  if (/<[^>]+\son\w+\s*=/i.test(page)) found.push('Skript in einem Attribut');
  if (/<(iframe|object|embed)\b/i.test(page)) found.push('eingebettete Seite');
  return found;
}

test('jede Seite der Landingpage lädt nur eigene Skripte', () => {
  const pages = read(/\.html$/);
  assert.ok(pages.length > 5);
  for (const { name, text } of pages) assert.deepEqual(wrong(text), [], name);
});

test('der Test erkennt, was nicht erlaubt ist', () => {
  assert.deepEqual(wrong(`${policy}<script src="main.js"></script>`), []);
  for (const bad of ['<script src="main.js"></script>', `<script src="main.js"></script>${policy}`, ...['<script src="https://fremd.example/x.js"></script>', '<script src="//fremd.example/x.js"></script>', '<script>alert(1)</script>', '<img src="x.png" onerror="alert(1)">', '<iframe src="https://fremd.example"></iframe>'].map((tag) => policy + tag)]) assert.equal(wrong(bad).length, 1, bad);
});

test('kein Skript der Landingpage meldet einen Service Worker an oder lädt etwas nach', () => {
  const scripts = read(/\.m?js$/);
  assert.ok(scripts.length > 0);
  for (const { name, text } of scripts) assert.doesNotMatch(text, /serviceWorker|import\s*\(|importScripts|createElement\(\s*['"]script|https?:\/\//, name);
});
