/**
 * Öffnet Belegritter für eine Persona (docs/personas.md): eigener Betrieb, eigene Dateien, eigener Browser.
 * `node test/persona/start.ts <Betrieb> <Ordner> [handy]` läuft, bis man es beendet; `handy` zeigt die Oberfläche so schmal wie auf dem Telefon. Bedient wird mit `hand.ts`.
 */
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createInterface } from 'node:readline';
import { json } from 'node:stream/consumers';
import { chromium } from 'playwright-core';
import { businesses } from '../../testdaten/betriebe/alle.ts';
import { act, journal, type Wish } from './hands.ts';

const [name = '', folder = '', size] = process.argv.slice(2), business = businesses[name];
if (!business || !folder) throw new Error(`Aufruf: node test/persona/start.ts <${Object.keys(businesses).join('|')}> <Ordner> [handy]`);
const directory = resolve(folder);
await mkdir(directory, { recursive: true });
const businessFile = join(directory, 'betrieb.json');
await writeFile(businessFile, JSON.stringify(business));

const { BELEGRITTER_KEY_FILE: _, ...env } = process.env;
const server = spawn(process.execPath, ['src/server/main.ts', '--unsichtbar'], {
  stdio: ['ignore', 'pipe', 'inherit'],
  env: { ...env, BELEGRITTER_BETRIEB: businessFile, BELEGRITTER_DATENBANK: join(directory, 'belegritter.db'), BELEGRITTER_LOGBUCH: join(directory, 'logbuch.db'), BELEGRITTER_ORDNER: join(directory, 'Belege'), BELEGRITTER_TAKT_MINUTEN: '0', BELEGRITTER_MODELLE: env.BELEGRITTER_MODELLE ?? join(directory, 'modelle') },
});
const url = await new Promise<string>((found, failed) => {
  createInterface({ input: server.stdout }).on('line', (line) => { const url = /http:\/\/\S+/.exec(line)?.[0]; if (url) found(url); });
  server.once('exit', (code) => { failed(new Error(`Der Server hat sich beendet (${code}).`)); });
});

const browser = await chromium.launch({ channel: 'chrome', headless: true }), page = await browser.newPage({ ...(size === 'handy' ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 850 } }), reducedMotion: 'reduce' });
const { log, close: closeLog } = await journal(join(directory, 'verlauf.jsonl'));
// Was der Browser meldet, ist ein Befund, auch wenn die Persona nichts davon sieht.
page.on('pageerror', (error) => { log({ error: error.message }); });
page.on('console', (m) => { if (m.type() === 'error') log({ error: m.text() }); });
page.on('response', (r) => { if (r.status() >= 400) log({ error: `${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}` }); });
await page.goto(url);
/** Das Gespräch und der Stand der Bücher, wie die Anwendung sie zeigt. Im Übungsbetrieb liegt beides nur im Speicher, deshalb wird es nach jedem Handgriff abgelegt. */
const keep = async () => {
  const state = await page.evaluate(async (names) => Object.fromEntries(await Promise.all(names.map(async (name) => {
    const answer = await fetch(`/api/${name}`);
    return [name, answer.ok ? await answer.json() as unknown : answer.status];
  }))), ['chat', 'receipts', 'questions', 'transactions', 'rules', 'log', 'reports']);
  await writeFile(join(directory, 'stand.json'), JSON.stringify(state, null, 1));
};
const hands = createServer((req, res) => {
  void (async () => {
    const wish = await json(req) as Wish, started = Date.now();
    const answer = await act(page, directory, wish).catch((error: unknown) => `Das ging nicht: ${String(error instanceof Error ? error.message : error).split('\n').slice(0, 6).join(' ')}`);
    log({ ...wish, ms: Date.now() - started, ...(answer.startsWith('Das ging nicht') ? { failed: answer } : {}) });
    await keep().catch((error: unknown) => { log({ error: `Stand nicht abgelegt: ${String(error)}` }); });
    res.end(answer);
  })();
});
await new Promise<void>((done) => { hands.listen(0, '127.0.0.1', done); });
await writeFile(join(directory, 'sitzung.json'), JSON.stringify({ port: (hands.address() as AddressInfo).port }));
console.log(`Bereit: ${directory}`);
const end = () => { server.kill(); hands.close(); void browser.close().then(closeLog).finally(() => process.exit(0)); };
process.once('SIGINT', end);
process.once('SIGTERM', end);
server.once('exit', end);
