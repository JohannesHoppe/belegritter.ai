/** Hält Design-Handbuch, Webseite und Anwendung gleich. Gemeinsame Quelle ist `landing/ds/marke.css`. */
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { normalize } from 'node:path';
import { test } from 'node:test';

const read = (path: string) => readFileSync(path, 'utf8');
const brand = read('landing/ds/marke.css');
const site = read('landing/landing.css');
const pages = globSync('landing/design-system/*.html').sort();
const book = pages.map(read).join('\n');
const colours = new Map([...brand.matchAll(/--farbe-([\w-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1] ?? '', m[2] ?? '']));

function contrast(a: string, b: string): number {
  const light = (name: string) => {
    const hex = colours.get(name);
    assert.ok(hex, `Farbe ${name} fehlt in marke.css`);
    const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [dark = 0, bright = 0] = [light(a), light(b)].sort((x, y) => x - y);
  return (bright + 0.05) / (dark + 0.05);
}

test('das Handbuch zeigt jede Farbe mit ihrem gültigen Wert', () => {
  const shown = new Map([...book.matchAll(/data-farbe="([\w-]+)".*?<code>(#[0-9a-f]{6})<\/code>/g)].map((m) => [m[1] ?? '', m[2] ?? '']));
  assert.deepEqual([...shown].sort(), [...colours].sort());
});

test('jeder genannte Kontrast stimmt', () => {
  const named = [...book.matchAll(/data-kontrast="([\w-]+) ([\w-]+)">[^<]*?([\d,]+):1</g)];
  assert.ok(named.length >= 10);
  for (const [, a = '', b = '', value = ''] of named) assert.equal(value, contrast(a, b).toFixed(1).replace('.', ','), `${a} mit ${b}`);
});

test('Text ist überall lesbar', () => {
  const text: [string, string][] = [['tinte', 'papier'], ['papier', 'rot'], ['papier', 'rot-tief'], ['tinte', 'orange'], ['tinte', 'limette'], ['tinte', 'petrol']];
  for (const ground of ['papier', 'flaeche', 'flaeche-tief']) text.push(['tinte', ground], ['grau', ground]);
  for (const tone of ['orange', 'limette', 'violett', 'petrol', 'rot']) text.push(['tinte', `${tone}-hell`]);
  for (const [a, b] of text) assert.ok(contrast(a, b) >= 4.5, `${a} auf ${b}: ${contrast(a, b).toFixed(2)}`);
  assert.ok(contrast('rahmen', 'papier') >= 3);
});

test('das Fenster öffnet sich im Seitengrund der Marke', () => {
  assert.equal(/backgroundColor: '(#[0-9a-f]{6})'/.exec(read('desktop/main.ts'))?.[1], colours.get('papier'));
});

test('feste Farbwerte stehen nur in marke.css', () => {
  for (const path of [...globSync('landing/**/*.css'), ...globSync('app/src/**/*.{css,scss}')]) {
    if (path === normalize('landing/ds/marke.css')) continue;
    assert.doesNotMatch(read(path).replace(/\/\*[\s\S]*?\*\//g, ''), /#[0-9a-f]{3,8}\b(?=[^{}]*[;}])|\brgba?\(\s*\d/i, path);
  }
});

test('Webseite, Handbuch und Anwendung laden dieselbe Datei', () => {
  for (const path of globSync('landing/**/*.html')) assert.match(read(path), /href="(\.\.\/)?ds\/marke\.css"/, path);
  assert.match(read('app/src/styles.scss'), /@import '\.\.\/\.\.\/landing\/ds\/marke\.css'/);
});

test('jeder gemeinsame Baustein steht im Handbuch', () => {
  const names = new Set([...(brand + site).matchAll(/\.((?:marker|ton|btn|etikett|chip|karte|bubble|hinweis)(?:-[a-z]+)*)\b/g)].map((m) => m[1] ?? ''));
  // Diese gehören zu einem einzelnen Bild der Landingpage.
  for (const only of ['chip-stopp']) names.delete(only);
  const used = new Set([...book.matchAll(/class="([^"]*)"/g)].flatMap((m) => (m[1] ?? '').split(/\s+/)));
  assert.deepEqual([...names].filter((name) => !used.has(name)), []);
});

test('jeder Abschnitt sagt, ob er abgesprochen oder ein Vorschlag ist', () => {
  for (const path of pages) {
    for (const [, head = ''] of read(path).matchAll(/<div class="head stack flow">([\s\S]*?)<\/div>/g)) {
      assert.match(head, /etikett-erledigt">Abgesprochen(?: am \d\d\.\d\d\.\d{4})?<|etikett-ansehen">Vorschlag</, `${path}: ${/<h2>(.*?)<\/h2>/.exec(head)?.[1] ?? ''}`);
    }
  }
});

test('die Prompts nennen nur Farben aus marke.css', () => {
  const known = new Set([...colours.values(), '#ff00ff']); // Magenta ist die Fläche zum Ausstanzen.
  const prompts = [...read('landing/design-system/prompts.html').matchAll(/<pre>([\s\S]*?)<\/pre>/g)].map((m) => m[1] ?? '');
  assert.ok(prompts.length >= 8);
  for (const prompt of prompts) for (const [hex] of prompt.matchAll(/#[0-9a-f]{6}/gi)) assert.ok(known.has(hex.toLowerCase()), hex);
});

test('das Handbuch ist erreichbar, aber nicht verlinkt und nicht für Suchmaschinen', () => {
  for (const path of pages) assert.match(read(path), /name="robots" content="noindex"/, path);
  for (const path of ['landing/index.html', 'landing/sitemap.xml']) assert.doesNotMatch(read(path).replace(/<!--[\s\S]*?-->/g, ''), /design-system/, path);
});
