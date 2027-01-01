import assert from 'node:assert/strict';
import { existsSync, globSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { test } from 'node:test';
import { z } from 'zod';
import { tools } from '../src/agent/tools.ts';

// Aufbau: docs/zielarchitektur.md. Ein Teil darf nur Teile benutzen, die hier weiter unten stehen, also weiter innen liegen.
const layers = [['start'], ['server'], ['debug'], ['flow'], ['agent'], ['practice'], ['lexware', 'portals'], ['speech'], ['storage', 'documents', 'rates', 'mail', 'remote', 'browser'], ['signIn'], ['knowledge'], ['core', 'settings']];

const root = join(import.meta.dirname, '..');
const files = (pattern: string) => globSync(pattern, { cwd: root, exclude: (name) => /(^|[\\/])(node_modules|dist|\.angular)$/.test(String(name)) }).map((path) => path.split(sep).join('/'));

function imports(path: string): string[] {
  const code = readFileSync(join(root, path), 'utf8');
  return [...code.matchAll(/^\s*(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]|\b(?:import|require)\(\s*['"]([^'"]+)['"]/gm)].map((m) => (m[1] ?? m[2] ?? m[3])!);
}
const target = (path: string, specifier: string) => relative(root, join(root, dirname(path), specifier)).split(sep).join('/');

/** `src/core/x.ts` gehört zu `core`. Direkt in `src/` liegen die Startdateien, dazu Browser und Einstellungen. */
function part(path: string): string {
  const [, folder = '', file] = path.split('/');
  return file !== undefined ? folder : ['browser.ts', 'settings.ts'].includes(folder) ? folder.slice(0, -3) : 'start';
}
const depth = (name: string) => layers.findIndex((layer) => layer.includes(name));

test('Abhängigkeiten zeigen nur nach innen', () => {
  const sources = files('src/**/*.ts');
  assert.ok(sources.length > 0);
  const wrong: string[] = [];
  for (const path of sources) {
    const own = part(path);
    assert.notEqual(depth(own), -1, `${path}: der Teil „${own}“ fehlt in der Reihenfolge`);
    for (const specifier of imports(path).filter((s) => s.startsWith('.'))) {
      const to = target(path, specifier);
      if (!to.startsWith('src/') || (part(to) !== own && depth(part(to)) <= depth(own))) wrong.push(`${path} benutzt ${to}`);
    }
  }
  assert.deepEqual(wrong, []);
});

test('der Kern kennt weder Pakete noch Dateien, Netz oder Prozesse', () => {
  for (const path of files('src/core/**/*.ts')) {
    assert.deepEqual(imports(path).filter((s) => !s.startsWith('.')), [], path);
    assert.doesNotMatch(readFileSync(join(root, path), 'utf8'), /\bfetch\(|\bprocess\.|\bWebSocket\(/, path);
  }
});

test('Oberfläche und Landingpage kennen vom Rest nur die Schnittstelle und den Kanal zum Rechner', () => {
  for (const path of files('{app,landing}/**/*.{ts,js,mjs}')) {
    const own = path.split('/')[0]!;
    for (const specifier of imports(path).filter((s) => s.startsWith('.'))) {
      const to = target(path, specifier);
      // Dazu kommt der Kanal zum Rechner, den die Oberfläche auf dem Handy selbst spricht. Er benutzt nur, was der Browser mitbringt.
      if (own === 'app' && /^src\/(server\/protocol|remote\/phone)(\.ts)?$/.test(to)) continue;
      assert.ok(to.startsWith(`${own}/`), `${path} benutzt ${to}`);
    }
  }
  assert.ok(existsSync(join(root, 'src/server/protocol.ts')));
  assert.deepEqual(imports('src/server/protocol.ts'), [], 'die Schnittstelle besteht nur aus Typen');
  assert.deepEqual(['channel', 'wire', 'phone'].map((name) => imports(`src/remote/${name}.ts`)), [[], [], ['./channel.ts', './wire.ts']], 'der Kanal läuft auch im Browser');
});

// Wer hier etwas ergänzt, gibt Belegritter ein neues Ziel im Netz. Dann gehört es auch in docs/datenschutz.md.
test('nur bekannte Stellen sprechen mit dem Netz', () => {
  const allowed = {
    'src/agent/chatGptPlan.ts': 'das ChatGPT-Abo des Nutzers', 'src/agent/chatGptSignIn.ts': 'die Anmeldung bei ChatGPT', 'src/agent/localModel.ts': 'das Modell auf diesem Rechner', 'src/agent/openRouterSignIn.ts': 'die Anmeldung bei OpenRouter', 'src/agent/providers.ts': 'der KI-Anbieter, den der Nutzer gewählt hat, mit seinem Schlüssel', 'src/browser.ts': 'das eigene Browserfenster', 'src/documents/ocr/loadModels.ts': 'die Texterkennung und die Spracherkennung laden',
    'src/lexware/publicApi.ts': 'Lexware', 'src/mail/gmail.ts': 'das Postfach des Nutzers bei Google', 'src/mail/googleSignIn.ts': 'die Anmeldung bei Google', 'src/portals/amazon.ts': 'die Rechnungen des Nutzers bei Amazon, in seinem Browserfenster', 'src/portals/website.ts': 'das Impressum einer Webseite, die der Nutzer in seinem Satz nennt', 'src/rates/ecb.ts': 'der Wechselkurs der Europäischen Zentralbank', 'src/remote/host.ts': 'der Vermittler zum gekoppelten Handy, nur mit verschlüsselten Paketen', 'src/remote/phone.ts': 'dieselbe Verbindung von der Seite des Handys', 'src/remote/push.ts': 'der Push-Dienst des Handys, wenn der Nutzer Benachrichtigungen einschaltet, nur mit verschlüsseltem Text', 'src/server/http.ts': 'die eigene Oberfläche', 'src/server/newVersion.ts': 'welche Versionen des Belegritters es gibt, ohne jede Angabe zum Nutzer', 'src/server/proxy.ts': 'kein eigenes Ziel, nur der Weg über den Proxy, den das Betriebssystem nennt', 'src/server/subscription.ts': 'ob das Abo bezahlt ist, nur mit der zufälligen Nummer der Installation', 'src/signIn/askInBrowser.ts': 'nimmt auf diesem Rechner die Antwort nach einer Anmeldung im Browser entgegen',
  };
  const network = /(?<![.\w])fetch\b(?!'| failed)|\bnew (?:WebSocket|EventSource|XMLHttpRequest)\(|['"]node:(?:net|http|https|http2|tls|dgram)['"]/;
  // Die Übungsseiten rufen nur den eigenen Server auf, der sie ausliefert.
  const found = files('src/**/*.{ts,js,mjs,cjs}').filter((path) => network.test(readFileSync(join(root, path), 'utf8').replaceAll("fetch('/uebung'", '')));
  assert.deepEqual(found.sort(), Object.keys(allowed));
  // Dort legt der Nutzer seinen Schlüssel an oder liest nach. Belegritter zeigt nur den Link.
  const links = ['amtliche-handbuecher.bundesfinanzministerium.de', 'app.sv-meldeportal.de', 'admin.mistral.ai', 'aistudio.google.com', 'business.safety.google', 'chatgpt.com', 'console.hetzner.com', 'console.mistral.ai', 'console.scaleway.com', 'datenbank.nwb.de', 'docs.hetzner.com', 'eibe.bff-online.de', 'eur-lex.europa.eu', 'finanzen.hessen.de', 'help.lexware.de', 'informationsportal.de', 'keyset.cloud', 'legal.mistral.ai', 'lexetius.com', 'openai.com', 'platform.claude.com', 'platform.openai.com', 'portal.stackit.cloud', 'stackit.com', 'www.bundesfinanzministerium.de', 'www.anthropic.com', 'www.bundesfinanzhof.de', 'www.bundesgesundheitsministerium.de', 'www.bundesverfassungsgericht.de', 'www.deutsche-rentenversicherung.de', 'www.bzst.de', 'www.elster.de', 'www.ihk-muenchen.de', 'www.gtai.de', 'www.gesetze-bayern.de', 'www.gesetze-im-internet.de', 'www.ihk.de', 'www.kuenstlersozialkasse.de', 'www.lexware.de', 'www.rv.hessenrecht.hessen.de', 'www.scaleway.com', 'www.steuerzahler.de', 'www.tk.de', 'www.verbraucherzentrale.de', 'www.iww.de', 'www.recht.bund.de'];
  const hosts = new Set(files('{src,desktop}/**/*.{ts,js,mjs,cjs}').flatMap((path) => [...readFileSync(join(root, path), 'utf8').matchAll(/['"`]https?:\/\/([a-z0-9.-]+)/g)].map((m) => m[1]!)));
  assert.deepEqual([...hosts].filter((h) => !links.includes(h)).sort(), ['127.0.0.1', 'accounts.google.com', 'api.anthropic.com', 'api.eu.mistral.ai', 'api.github.com', 'api.lexware.io', 'api.openai-compat.model-serving.eu01.onstackit.cloud', 'api.openai.com', 'api.scaleway.ai', 'app.lexware.de', 'auth.openai.com', 'belegritter.ai', 'data-api.ecb.europa.eu', 'generativelanguage.googleapis.com', 'gmail.googleapis.com', 'huggingface.co', 'inference.hetzner.com', 'oauth2.googleapis.com', 'openrouter.ai', 'relay.belegritter.ai', 'www.amazon.de', 'www.googleapis.com']);
});

// docs/harness.md: Ein Ablauf in Lexware ist genau ein Werkzeug. Welche Knöpfe dahinterstehen, weiß nur der Code.
test('die KI klickt nicht selbst: Sie kennt weder Browser noch Abläufe, und kein Werkzeug fragt danach', () => {
  for (const path of files('src/agent/**/*.ts')) {
    // Aus Lexware kommt nur die Auskunft, ob eine Störung vorübergeht.
    const outside = imports(path).filter((s) => /browser|playwright|\/portals\/|\/lexware\/|\/flow\//.test(s) && !(path === 'src/agent/providers.ts' && s === '../lexware/publicApi.ts'));
    assert.deepEqual(outside, [], path);
    assert.doesNotMatch(readFileSync(join(root, path), 'utf8'), /\bpage\.\w+\(|\blocator\(/, path);
  }
  for (const [name, { fields }] of Object.entries(tools)) assert.doesNotMatch(`${name} ${Object.keys(z.toJSONSchema(fields).properties ?? {}).join(' ')}`, /klick|knopf|taste|selektor|selector|button|click|xpath|koordinate/i, name);
});

test('in Lexware und in Portalen führt jeder Klick durch die Klicksperre', () => {
  for (const path of files('src/{lexware,portals}/**/*.ts')) {
    const code = readFileSync(join(root, path), 'utf8');
    assert.doesNotMatch(code, /\bpage\.(click|dblclick|check|tap|touchscreen|mouse\.(?!move))\b|\.dispatchEvent\(|\.elementHandles?\(/, path);
    assert.deepEqual([...code.matchAll(/\.press\(([^)]*)\)/g)].map((m) => m[1]).filter((key) => key !== "'Tab'" && key !== "'Escape'"), [], `${path}: Eingabe- und Leertaste drücken Knöpfe`);
  }
});

test('in der Oberfläche lädt sich nichts im Kreis', () => {
  // Ein Kreis geht gut, bis sich die Ladereihenfolge ändert. Dann öffnet sich ein Fenster nicht mehr, und kein anderer Test merkt es.
  const sources = files('app/src/app/**/*.ts').filter((path) => !path.endsWith('.spec.ts')), done = new Set<string>();
  assert.ok(sources.length > 50);
  // Reine Typen und was erst auf Abruf lädt, zählt nicht.
  const needs = (path: string) => [...readFileSync(join(root, path), 'utf8').matchAll(/^import (?!type\b)[^;]*?from '(\.[^']+)'/gm)].map((m) => `${target(path, m[1]!).replace(/\.ts$/, '')}.ts`);
  const visit = (path: string, way: string[]): void => {
    assert.ok(!way.includes(path), [...way.slice(way.indexOf(path)), path].join(' → '));
    if (done.has(path)) return;
    for (const next of needs(path)) visit(next, [...way, path]);
    done.add(path);
  };
  for (const path of sources) visit(path, []);
});

test('Belegritter schreibt keine Logdatei, und nur diese Stellen der Anwendung geben überhaupt etwas aus', () => {
  // Jede davon ist gelesen. Die `…Process.ts` geben ihr Ergebnis nur an den Prozess zurück, der sie gestartet hat, die übrigen nennen weder Angaben aus Belegen noch Schlüssel. Die Befehle direkt unter `src` zeigen dem Nutzer seine Daten im eigenen Terminal, `src/debug` ist der Mitschnitt für die Entwicklung.
  const allowed = ['src/documents/ocr/fetchModels.ts', 'src/documents/ocr/ocrProcess.ts', 'src/documents/pdfImageProcess.ts', 'src/documents/pdfTextProcess.ts', 'src/server/main.ts', 'src/server/newVersion.ts', 'src/server/phoneStore.ts', 'src/server/phones.ts', 'src/server/practice.ts', 'src/server/rhythm.ts'];
  const found = files('src/*/**/*.ts').filter((path) => !path.startsWith('src/debug/') && /(?<!\/)\bconsole\.|process\.std(?:out|err)|appendFile|createWriteStream/.test(readFileSync(join(root, path), 'utf8')));
  assert.deepEqual(found.sort(), allowed);
});

test('fremde PDFs liest nur der abgeschottete Prozess', () => {
  const readers = files('{src,desktop}/**/*.ts').filter((path) => /from '[^']*\/readPdf\.ts'/.test(readFileSync(join(root, path), 'utf8')));
  assert.deepEqual(readers, ['src/documents/pdfTextProcess.ts']);
});

test('ein Weg innerhalb der Anwendung sieht aus wie ein Knopf, und sein Icon zeigt, wohin er führt', async () => {
  let inside = 0, outside = 0;
  for (const path of files('app/src/app/**/*.{html,ts}').filter((f) => !f.endsWith('.spec.ts'))) {
    const source = readFileSync(join(root, path), 'utf8');
    for (const [, tag = '', body = ''] of source.matchAll(/(<a\s(?:"[^"]*"|[^">])*>)(.*?)<\/a\s*>/gs)) {
      assert.doesNotMatch(tag, /\shref="\//, `${path}: eigene Seiten über routerLink, sonst lädt die Anwendung neu`);
      const within = /\brouterLink\]?=/.test(tag), button = /\bmatButton\b/.test(tag), text = body.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim(), where = `${path}: „${text}“`;
      // Einen unterstrichenen Link erwartet man nur zu einer Webseite.
      if (within) { inside++; assert.ok(button || /\bmat-list-item\b|class="(?:tile|shell-brand)"/.test(tag), `${where} sieht nicht aus wie ein Knopf`); }
      if (!button) continue;
      const icons = body.match(/<mat-icon\b[^>]*>/g) ?? [], end = icons[0]?.includes('iconPositionEnd');
      assert.equal(icons.length, 1, `${where} braucht genau ein Icon`);
      if (!within) { outside++; assert.ok(end && icons[0]!.includes('"open_in_new"'), `${where} führt ins Netz`); }
      else if (icons[0]!.includes('"arrow_forward"')) assert.ok(end, `${where}: der Pfeil steht hinter dem Text`);
      assert.doesNotMatch(text, /^(?:Weiter|Öffnen)$/, `${where} nennt das Ziel nicht`);
    }
    // Auch ein Sprung auf derselben Seite führt woandershin.
    for (const [whole] of source.matchAll(/<(a|button)\s(?:"[^"]*"|[^">])*>\s*Zu[mr]? .*?<\/\1\s*>/gs)) assert.match(whole, /iconPositionEnd\s+svgIcon="arrow_forward"/, path);
  }
  assert.ok(inside > 5 && outside > 5);
});
