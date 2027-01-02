/**
 * Die Handy-App auf einem simulierten iPhone, bedient über Apples eigenes Testwerkzeug: echtes Safari, echtes „Zum Home-Bildschirm“, getrennte Speicher.
 * Der Rechner daneben läuft im Übungsbetrieb. Was am iPhone geschieht, steht in `test/iphone/Handy/HandyTest.swift`; braucht es dort den Rechner, bittet es hier darum.
 * Jeder Lauf legt sich ein frisches iPhone an und löscht es danach. Auf einem benutzten lägen noch Symbole früherer Läufe auf dem Startbildschirm.
 * Nur auf dem Mac mit Xcode. `BELEGRITTER_IPHONE` wählt das Modell, ohne Angabe ein iPhone 17. Mit `BELEGRITTER_BILDER=<Ordner>` bleiben Bildschirmfotos.
 */
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { availableParallelism, homedir, loadavg } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import type { Readable } from 'node:stream';
import { json } from 'node:stream/consumers';
import { setTimeout as sleep } from 'node:timers/promises';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { listen, pairingUrl } from '../fixtures/phonePages.ts';
import { checkLostTap, lastTap, loadedPage } from '../fixtures/fingers.ts';
import { phoneStage } from '../fixtures/phoneStage.ts';
import { testFolder } from '../fixtures/testFolder.ts';

const project = join(import.meta.dirname, '..', 'iphone', 'Handy.xcodeproj');
const { BELEGRITTER_IPHONE: model = 'iPhone 17', BELEGRITTER_BILDER: pictures } = process.env;
const run = promisify(execFile), simctl = async (...args: string[]) => (await run('xcrun', ['simctl', ...args])).stdout;

/** Legt ein iPhone mit dem neuesten iOS dieses Xcode an und startet es auf Deutsch. */
async function newPhone(): Promise<string> {
  // Zwei Simulatoren zugleich überlasten einen Rechner so, dass beide Tests zu Unrecht scheitern.
  for (const until = Date.now() + 15 * 60_000; / \(Booted\)/.test(await simctl('list', 'devices'));) { assert.ok(Date.now() < until, 'Seit einer Viertelstunde läuft hier ein anderer Simulator.'); await sleep(5000); }
  const id = (await simctl('create', 'belegritter-test', model)).trim();
  const settings = join(homedir(), 'Library/Developer/CoreSimulator/Devices', id, 'data/Library/Preferences');
  await mkdir(settings, { recursive: true });
  // Vor dem ersten Start geschrieben, spart es einen Neustart.
  await writeFile(join(settings, '.GlobalPreferences.plist'), '<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>AppleLanguages</key><array><string>de-DE</string></array><key>AppleLocale</key><string>de_DE</string></dict></plist>');
  await simctl('bootstatus', id, '-b');
  return id;
}

/** Startet xcodebuild und zeigt daraus gleich, was zum Test gehört. Scheitert es, kommen auch die letzten Zeilen davor. */
async function xcodebuild(action: string, where: string, built: string, minutes: number, more: Record<string, string> = {}): Promise<void> {
  const build = spawn('xcodebuild', [action, '-project', project, '-scheme', 'Handy', '-destination', where, '-derivedDataPath', built], { env: { ...process.env, ...more }, stdio: ['ignore', 'pipe', 'pipe'], timeout: minutes * 60_000 });
  const ended = once(build, 'close') as Promise<[number | null]>, last: string[] = [];
  let before = { at: 0, line: '' };
  const read = async (stream: Readable) => {
    for await (const line of createInterface({ input: stream })) {
      // Eine Adresse mit # könnte die aus dem QR-Code sein.
      if (line.includes('#')) continue;
      if (/^SCHRITT|error:|^Test Case/.test(line)) console.log(line.replace(/^\/.*\//, ''));
      // Hängt Apples Werkzeug an einer Stelle, sieht man es nur an der Lücke zwischen zwei Zeiten.
      const at = /^\s+t =\s+([\d.]+)s/.exec(line)?.[1];
      if (at) { if (Number(at) - before.at > 15) console.log(`LANGSAM ${Math.round(Number(at) - before.at)} s nach:${before.line}`); before = { at: Number(at), line }; }
      last.push(line); if (last.length > 40) last.shift();
    }
  };
  await Promise.all([read(build.stdout), read(build.stderr)]);
  const [code] = await ended;
  assert.equal(code, 0, `xcodebuild ${action}: ${code === null ? `nach ${minutes} Minuten abgebrochen` : 'gescheitert'}.\n${last.join('\n')}`);
}

test('auf dem iPhone: in Safari koppeln, dann die App auf dem Startbildschirm', async (t) => {
  const built = await testFolder(t);
  if (pictures) await mkdir(pictures, { recursive: true });
  // Nacheinander: Fährt daneben ein iPhone hoch, startet Chrome auf den kleinen Macs von GitHub minutenlang nicht.
  const stage = await phoneStage({ watchFinger: true });
  t.after(() => stage.close());
  const { computer, base } = stage;
  // Die Seite am Rechner bleibt ab hier offen, wie beim Nutzer. Neben dem Simulator lädt ein Mac von GitHub sie nicht verlässlich, und auch ein Klick dauert dort manchmal sehr lange.
  computer.setDefaultTimeout(50_000);
  await computer.getByTestId('phone-pair').waitFor();
  let reloads = 0;
  computer.on('domcontentloaded', () => { reloads++; });
  console.log('SCHRITT der Rechner läuft');
  await xcodebuild('build-for-testing', 'generic/platform=iOS Simulator', built, 5);
  console.log('SCHRITT der Test ist gebaut');
  const iPhone = await newPhone();
  t.after(() => simctl('delete', iPhone));
  console.log(`SCHRITT ${model} läuft`);
  // Nach dem Hochfahren richtet iOS noch minutenlang im Hintergrund ein. Vorher zu tippen, prüfte nur die Geduld.
  const busy = () => loadavg()[0]! / availableParallelism();
  for (const until = Date.now() + 10 * 60_000; busy() > 3 && Date.now() < until;) await sleep(5000);
  console.log(`SCHRITT der Rechner ist zu ${Math.round(busy() * 100)} % ausgelastet`);
  if (busy() > 3) console.log((await run('ps', ['-Aro', 'pcpu,ucomm'])).stdout.split('\n').slice(0, 9).join('\n'));
  // Beim allerersten Mal braucht Safari auf einem neuen iPhone minutenlang. Das soll nicht als Fehler unserer Seite zählen.
  // Die Bilder sind zum Nachsehen da und prüfen nichts. Hängt Apples Werkzeug auf einem überlasteten Mac, fehlt nur das Bild.
  const picture = async (name: string) => {
    if (!pictures) return;
    const file = join(pictures, `${name.replace(/[^\w-]/g, '')}.png`);
    // Das Programm dahinter kann seine eigene Frist überleben.
    const shot = run('xcrun', ['simctl', 'io', iPhone, 'screenshot', file], { timeout: 30_000, killSignal: 'SIGKILL' }).then(() => true, () => false);
    if (!await Promise.race([shot, sleep(30_000, false, { ref: false })])) console.log(`SCHRITT Bild „${name}“ fehlt`);
  };
  const loaded = () => stage.seen.some((url) => /main-\w+\.js/.test(url));
  for (let n = 1; !loaded(); n++) {
    await picture(`safari-${n}`);
    assert.ok(n < 8, 'Safari lädt die Seite nicht.');
    await simctl('openurl', iPhone, base);
    for (const until = Date.now() + 60_000; !loaded() && Date.now() < until;) await sleep(500);
  }
  console.log('SCHRITT Safari ist bereit');

  const told: string[] = [];
  /** Alles, was die Seiten bisher gemeldet haben, auch was schon im Protokoll steht. */
  const everything = () => [...told, ...stage.fingers];
  const take = () => { const came = stage.fingers.splice(0); told.push(...came); return came; };
  let ready: string | undefined;
  /** Jeder Lauf nennt den Abstand, auch ein grüner. Nur so zeigt sich, ob verlorene Fingertipps wirklich am Laden liegen. */
  const distance = () => {
    const tap = lastTap(everything()), expected = ready;
    ready = undefined;
    if (!tap) return;
    console.log(`SCHRITT der Finger tippte ${tap.afterLoading === undefined ? 'auf eine Seite, die kein pageshow meldete' : `${tap.afterLoading} s nach pageshow`}`);
    if (expected !== undefined && tap.page !== expected) throw new Error('Kurz vor dem Fingertipp lud die Seite neu. Der Test hat auf das Ende der falschen Seite gewartet.');
  };
  let before = 0, /** Der Teil eines Handgriffs, der gerade läuft. */ part = '';
  const acts: Record<string, (given: { text?: string }) => Promise<unknown>> = {
    open: () => simctl('openurl', iPhone, base),
    // Wie die Kamera: Sie öffnet die Adresse aus dem QR-Code in Safari. Die Adresse selbst bleibt hier und steht in keinem Protokoll.
    scan: async () => { part = 'QR-Code am Rechner holen'; const url = await pairingUrl(computer); part = 'Adresse am iPhone öffnen'; await simctl('openurl', iPhone, url).catch(() => { throw new Error('Das iPhone öffnet die Adresse aus dem QR-Code nicht.'); }); },
    accept: async ({ text }) => {
      assert.equal((await computer.getByTestId('phone-number').textContent())?.trim(), text, 'Beide zeigen dieselbe Zahl.');
      await computer.getByTestId('phone-accept').click();
      await computer.getByTestId('phone').waitFor();
    },
    remove: async () => {
      await computer.getByTestId('phone-remove').click();
      await computer.getByTestId('confirm-ok').click();
      await computer.getByTestId('phone').waitFor({ state: 'detached' });
    },
    disconnect: async () => { stage.disconnect(); },
    reconnect: () => stage.reconnect(),
    /** Der Nutzer schreibt am Rechner. Das Handy muss es von selbst zeigen. Der Satz geht ohne die Seite an den Server, denn hier zählt das iPhone. Das Gespräch am Rechner prüfen andere Tests. */
    write: ({ text }) => stage.say(text!),
    picture: ({ text }) => picture(text!),
    /** Ab jetzt zählt, welche Berührungen ankommen. */
    touching: async () => { for (const one of take()) console.log(`FINGER ${one}`); },
    touched: async () => { for (const one of stage.fingers) console.log(`FINGER ${one}`); distance(); },
    /**
     * Wartet, bis die offene Seite fertig geladen ist, und dann noch eine Sekunde. Zweimal kam auf einem überlasteten Mac bei einem Tipp höchstens 0,3 s vor oder nach pageshow kein click an. Warum, ist offen.
     * Ungeprüft bleibt dadurch ein Fingertipp, während die Seite noch lädt.
     */
    ready: async () => {
      part = 'auf das Ende des Ladens warten';
      for (const until = Date.now() + 50_000; Date.now() < until; await sleep(200)) {
        const page = loadedPage(everything());
        if (page === undefined) continue;
        await sleep(1000);
        if (loadedPage(everything()) === page) { ready = page; return; }
      }
      throw new Error('Die Seite meldet nicht, dass sie fertig geladen ist (pageshow fehlt). Der Test tippt deshalb nicht.');
    },
    /** Der letzte Fingertipp blieb ohne Wirkung. Danach zählt die Mitschrift neu. */
    lost: async () => { const came = take(); for (const one of came) console.log(`FINGER ${one}`); distance(); checkLostTap(came); },
    /** Ein Schritt am iPhone ist gescheitert. */
    state: async () => { console.log((await stage.state()).replace(/^/gm, 'ZUSTAND ')); for (const one of stage.fingers) console.log(`FINGER ${one}`); },
    /** Ab jetzt zählt, was das iPhone abruft. */
    listen: async () => { before = stage.seen.length; },
    /** Wartet, bis die App ihre Seite abgerufen hat und danach drei Sekunden lang nichts mehr. War sie noch offen, ruft sie nichts ab. */
    loaded: async () => {
      const start = Date.now();
      while (stage.seen.length === before && Date.now() - start < 20_000) await sleep(250);
      const first = Date.now() - start;
      if (stage.seen.length === before) return;
      for (let last = -1; last !== stage.seen.length;) { last = stage.seen.length; await sleep(3000); }
      console.log(`SCHRITT die App hat ihre Seite nach ${Math.round(first / 1000)} s abgerufen und nach ${Math.round((Date.now() - start) / 1000)} s geladen`);
    },
  };
  let trouble: unknown;
  const helper = createServer((req, res) => {
    const act = acts[req.url!.slice(1)];
    part = '';
    const state = async () => (await stage.state().catch(() => 'Der Zustand ließ sich nicht feststellen.')).replace(/^/gm, 'ZUSTAND ');
    // Das iPhone wartet höchstens 60 s. Hängt ein Handgriff, stünde sonst nirgends, woran.
    const slow = setTimeout(() => { const at = part; void state().then((text) => console.log(`HÄNGT seit 45 s: ${req.url}${at ? `, ${at}` : ''}\n${text}`)); }, 45_000);
    void (async () => { if (!act) throw new Error(`Unbekannt: ${req.url}`); await act(await json(req) as { text?: string }); })()
      .then(() => res.end(), async (error: unknown) => {
        trouble ??= error;
        console.log(await state());
        res.writeHead(500).end();
      }).finally(() => clearTimeout(slow));
  });
  const at = await listen(helper);
  t.after(() => { helper.close(); helper.closeAllConnections(); });

  await xcodebuild('test-without-building', `id=${iPhone}`, built, 20, { TEST_RUNNER_RECHNER: at }).catch((error: unknown) => { throw trouble ?? error; });
  // Der Browser am Rechner verliert im Funkloch nichts, denn es liegt zwischen Vermittler und Handy.
  assert.deepEqual(stage.problems, []);
  assert.equal(reloads, 0, 'Die Seite am Rechner blieb die ganze Zeit offen.');
});
