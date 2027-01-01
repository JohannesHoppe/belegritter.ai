/** Startet Belegritter mit Oberfläche. Den API-Schlüssel verwahrt die Desktop-Hülle; ohne sie kann BELEGRITTER_KEY_FILE eine Datei nennen, in der er steht. */
import { showLexwareIn } from '../browser.ts';
import { explain } from '../core/words.ts';
import { mkdir, readFile as readText } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { localChoices, usualServers, withRoom } from '../agent/localModel.ts';
import { loadImprint } from '../portals/website.ts';
import { assistantWith } from '../agent/assistant.ts';
import { AboutStore } from './aboutStore.ts';
import { readerWith } from '../agent/readReceipt.ts';
import { fixedMind, nameOf, readsFiles, thinkingWith, wantsFewTools } from '../agent/providers.ts';
import { adaptTexts, type Adaption } from '../agent/adaptTexts.ts';
import { catalog } from '../core/catalog.ts';
import { dayOf } from '../core/day.ts';
import { loadModels } from '../documents/ocr/loadModels.ts';
import { checkModels } from '../documents/ocr/models.ts';
import { readDocument } from '../documents/readDocument.ts';
import { PublicApi } from '../lexware/publicApi.ts';
import { defaultInbox, defaultModelDir, parseSettings, recordingDir, storagePaths } from '../settings.ts';
import { ChatStore } from '../storage/chatStore.ts';
import { readGoogleApp } from '../mail/googleApp.ts';
import { MailStore } from '../storage/mailStore.ts';
import { OwnStore } from '../storage/ownStore.ts';
import { ShareStore } from '../storage/shareStore.ts';
import { PaperStore } from '../storage/paperStore.ts';
import { createKey } from '../lexware/createKey.ts';
import { folderIn } from '../flow/inbox.ts';
import { RequestStore } from '../storage/requestStore.ts';
import { Thinker } from './thinker.ts';
import { Aliases } from '../core/aliases.ts';
import { looksLikePerson } from '../core/privateNames.ts';
import { FollowUpStore } from '../storage/followUpStore.ts';
import { NoteStore } from '../storage/noteStore.ts';
import { holdLock } from '../storage/lock.ts';
import { Logbook } from '../storage/logbook.ts';
import { PermissionStore } from '../storage/permissionStore.ts';
import { QuestionStore } from '../storage/questionStore.ts';
import { RhythmStore } from '../storage/rhythmStore.ts';
import { RuleStore } from '../storage/ruleStore.ts';
import { TextStore } from '../storage/textStore.ts';
import { askForFolder, fileStore, shellPhones, shellStore, type Shell } from './accessStore.ts';
import { Chat } from './chat.ts';
import { Connection } from './connection.ts';
import { Speech } from '../speech/speech.ts';
import { serve } from './http.ts';
import { LexwareWindow } from './lexwareWindow.ts';
import { lexwareIn } from './lexwareLine.ts';
import { Knock } from './knock.ts';
import { Busy, Live, watchedApi } from './live.ts';
import { openPractice, practiceBusiness, type Practice } from './practice.ts';
import { NewVersion } from './newVersion.ts';
import { phoneAddresses, Phones } from './phones.ts';
import { memoryPhones } from './phoneStore.ts';
import { Postbox } from './postbox.ts';
import type { Job } from './protocol.ts';
import { useProxy } from './proxy.ts';
import { Rhythm } from './rhythm.ts';
import { shopFrom, Subscription } from './subscription.ts';
import { Workbench } from './workbench.ts';

const env = process.env;
/** Die Verbindung zur Desktop-Hülle. Ohne sie läuft der Server für sich allein. */
const shell = (process as { parentPort?: Shell }).parentPort;
useProxy(env['BELEGRITTER_PROXY'] ?? '');
try {
  const args = process.argv.slice(2);
  const settings = parseSettings(args.filter((a) => a !== '--mitschnitt'));
  // Nur bei der Entwicklung (docs/mitschnitt.md). In den fertigen Installern fehlt dieser Teil.
  const recording = args.includes('--mitschnitt') ? (await import('../debug/startRecording.ts')).startRecording(recordingDir(settings.trial), { ...settings, node: process.version, platform: process.platform }) : undefined;
  const watch = <T extends object>(target: T, name: string): T => recording?.watch(target, name) ?? target;
  const access = shell && !env.BELEGRITTER_KEY_FILE ? shellStore(shell) : fileStore(env.BELEGRITTER_KEY_FILE);
  const { database: path, logbook: logPath } = storagePaths(settings.trial);
  for (const p of [path, logPath]) await mkdir(dirname(p), { recursive: true, mode: 0o700 });
  const lock = holdLock(path);
  const live = new Live(undefined, { recording: recording !== undefined });
  recording?.follow(live);
  const publicApi = new PublicApi('', { signal: () => live.signal });
  if (shell) showLexwareIn(lexwareIn(shell));
  const lexware = new LexwareWindow(settings, live, recording?.prepare);
  const rules = new RuleStore(path);
  rules.installDefaults(catalog);
  const logbook = new Logbook(logPath);
  logbook.beforeWriting = () => live.mayContinue();
  const stores = { rules: watch(rules, 'rules'), questions: watch(new QuestionStore(path), 'questions'), texts: watch(new TextStore(path), 'texts'), logbook: watch(logbook, 'logbook'), permissions: watch(new PermissionStore(path), 'permissions') };
  const models = env.BELEGRITTER_MODELLE ?? defaultModelDir();
  const today = () => dayOf();
  const localServers = env.BELEGRITTER_MODELL_URL ? [env.BELEGRITTER_MODELL_URL] : usualServers;
  const requests = new RequestStore(path), prompts = new OwnStore(path, 'prompt'), folders = new OwnStore(path, 'inbox'), business = new OwnStore(path, 'business'), company = new OwnStore(path, 'company'), tariff = new OwnStore(path, 'tariff'), license = new OwnStore(path, 'license'), ports = new OwnStore(path, 'port'), taxes = new OwnStore(path, 'taxes'), about = new AboutStore(business);
  const usualInbox = settings.trial ? `${defaultInbox()}-Testkonto` : defaultInbox(), inboxNow = () => env.BELEGRITTER_ORDNER ?? folders.own ?? usualInbox;
  const subscription = new Subscription({ store: license, shop: shopFrom(env), today });
  // Wer aus dem Quelltext arbeitet, holt sich Neues mit Git.
  const newVersion = shell ? new NewVersion({ current: (JSON.parse(await readText(join(import.meta.dirname, '..', '..', 'package.json'), 'utf8')) as { version: string }).version, changed: () => live.send({ type: 'changed', what: ['overview'] }) }) : undefined;
  const thinker = new Thinker({
    access, requests, prompts, today, fixed: fixedMind(env), local: { choices: () => localChoices(localServers), withRoom }, changed: () => live.send({ type: 'changed', what: ['assistant', 'questions'] }),
    build: (mind, ledger) => {
      const minded = (purpose: string) => thinkingWith(mind, { ledger: ledger(purpose), steadily: (ask, troubleOf, waitOf, tries) => live.steadily(ask, troubleOf, waitOf, tries), overhear: recording && ((talk) => { recording.note('model', talk); }) });
      return { helper: minded('Texte anpassen'), assistant: assistantWith(minded('Gespräch'), () => prompts.own, wantsFewTools(mind)), ...(readsFiles(mind) ? { reader: readerWith(minded('Beleg lesen'), nameOf(mind).model) } : {}) };
    },
  });
  /** Passt die Texte einer Vorlage mit dem Modell des Assistenten an. Namen von Personen gehen dabei nur als Platzhalter hinaus. */
  const adapt = async (adaption: Adaption, signal: AbortSignal) => {
    const { helper } = thinker;
    if (!helper) throw new Error('Dafür brauche ich den Assistenten. Richte ihn bitte in der Übersicht ein.');
    const aliases = new Aliases();
    aliases.learn(await workbench.names(about.sensitive));
    // Ein neuer Kunde ist noch kein Kontakt.
    if (looksLikePerson(adaption.to)) aliases.learn([{ name: adaption.to }]);
    return adaptTexts(adaption, helper, aliases, signal);
  };
  const { readFile } = watch({ readFile: (file: Uint8Array) => readDocument(file, models, live.signal) }, 'local');
  const searches = new MailStore(path), shares = new ShareStore(path), papers = new PaperStore(path);
  const postbox = new Postbox({ app: await readGoogleApp(env.BELEGRITTER_GOOGLE), access, searches, signal: () => live.signal, changed: () => live.send({ type: 'changed', what: ['mail'] }) });
  // Ohne die Verschlüsselung des Betriebssystems gelten Kopplungen nur bis zum Beenden.
  const phones = new Phones({ addresses: phoneAddresses(env), store: shell && !env.BELEGRITTER_KEY_FILE ? shellPhones(shell) : memoryPhones(), changed: () => live.send({ type: 'changed', what: ['phones'] }) });
  const workbench = watch(new Workbench({
    ...stores, company, taxes, papers, tariff, subscription, ...(newVersion ? { newVersion } : {}), shares, mail: { postbox, searches }, live, get inbox() { return inboxNow(); }, chooseInbox: shell && !env.BELEGRITTER_ORDNER ? async () => {
      const chosen = await askForFolder(shell, inboxNow());
      if (chosen) folders.own = await folderIn(chosen);
    } : undefined, api: watchedApi(watch(publicApi, 'lexware'), live), page: () => lexware.page(), aside: (work) => lexware.aside(work), checkReading: () => checkModels(models),
    loadReading: () => loadModels(models, { mayContinue: () => live.mayContinue(), step: (_file, position, count, work) => live.step('local', `Ich lade die Texterkennung, Teil ${position} von ${count}.`, work) }),
    /* Nur solange der Nutzer den Assistenten eingeschaltet hat. */ get reader() { return thinker.reader; }, get mind() { return thinker.name; },
    readFile, ...(recording ? { note: recording.note } : {}),
    adaptTexts: adapt, today, loadImprint,
  }), 'workbench');
  const rhythmStore = new RhythmStore(path);
  const chat = watch(new Chat({ hints: rhythmStore, about, store: new ChatStore(path), notes: new NoteStore(path), followUps: new FollowUpStore(path), workbench, live, today, get mind() { return thinker.name; }, goOn: () => thinker.goOn(), /* Der Nutzer kann ihn jederzeit ein- und ausschalten. */ get assistant() { return thinker.assistant; } }), 'chat');
  let practice: Practice | undefined;
  // Klickt der Nutzer mitten in der Arbeit in Lexware, hält das an. Die Hülle muss das wissen, bevor der Klick ankommt.
  let locked = false;
  live.subscribe((event) => {
    if (event.type !== 'activity' || (event.activity.lexware === 'works') === locked) return;
    locked = !locked;
    shell?.postMessage({ lexware: { locked } });
  });
  live.tell = (text) => { (practice?.chat ?? chat).tell({ text }); };
  /** Der Nutzer hat sich bei der Einrichtung im Lexware-Fenster angemeldet. */
  let windowOpen = false;
  const connection = new Connection(access, publicApi, async () => {
    await workbench.start();
    await chat.welcome();
    // Hat sich der Nutzer eben im Fenster angemeldet, merkt sich das der Arbeitsplatz. Ohne Texterkennung kann er keine Belege lesen, sie kommt deshalb von selbst.
    const next: Job[] = [...(windowOpen ? ['signIn' as const] : []), ...(workbench.overview().canRead ? [] : ['loadReading' as const])];
    for (const job of next) void live.patiently(() => workbench.begin({ job })).catch((error: unknown) => { live.note('local', explain(error), 'failed'); });
  }, {
    async begin() {
      const opened = await openPractice({ business: await practiceBusiness(env.BELEGRITTER_BETRIEB), live, visible: settings.visible, models, today, minds: thinker });
      await opened.workbench.start();
      await opened.chat.welcome();
      practice = opened;
    },
    async end() {
      if (live.busy) throw new Busy();
      await practice?.close();
      practice = undefined;
    },
  }, stores.permissions, {
    create: (report, agreed) => live.exclusive('signIn', () => live.step('browser', 'Bitte melde dich bei Lexware an. Ich warte so lange.', async () => {
      const page = await lexware.page();
      live.yourTurn(true);
      const key = await createKey(page, { report: (step, terms) => {
        report(step, terms);
        // Der Nutzer blickt noch auf das Lexware-Fenster, die Frage steht aber hier.
        if (step === 'agree') shell?.postMessage({ front: true });
      }, agreed, mayContinue: () => live.mayContinue() });
      windowOpen = true;
      return key;
    })),
    stop: () => live.stop(),
  });
  const speech = new Speech(models);
  // Tests stellen den Takt mit 0 ab, damit ihnen nichts dazwischenkommt.
  const everyMs = Number(env.BELEGRITTER_TAKT_MINUTEN ?? 60) * 60_000;
  const rhythm = new Rhythm({ store: rhythmStore, chat, live, everyMs, subscription, workbench: () => (connection.ready && !practice ? workbench : undefined) });
  if (everyMs > 0) { rhythm.start(); newVersion?.start(); }
  // Das Fenster soll sofort da sein. Die Oberfläche fragt nach dem Stand und wartet so lange.
  void connection.open();
  void postbox.open();
  void thinker.open();
  // Der Browser merkt sich Einstellungen der Oberfläche je Port. Deshalb nimmt er möglichst immer denselben.
  const { url, port, ask, close } = await serve({ phones, port: Number(ports.own ?? 0), speech, connection, postbox, thinker, workbench: () => practice?.workbench ?? workbench, chat: () => practice?.chat ?? chat, about: () => practice?.about ?? about, live, assets: join(import.meta.dirname, '..', '..', 'app', 'dist', 'browser'), ...(recording ? {
    remark: (remark) => { recording.note('remark', { ...remark }); },
    // Ein Bild der eigenen Oberfläche kann nur die Desktop-Hülle machen.
    seen: (seen) => { const nr = recording.ui({ ...seen }); if (seen.did === 'text') shell?.postMessage({ picture: nr }); },
  } : {}) });
  void phones.open(ask);
  const knock = new Knock({ notify: (message) => phones.notify(message), open: () => {
    const now = practice ?? { chat, workbench };
    // Ohne Lexware-Konto gibt es noch nichts zu fragen.
    if (!practice && !connection.ready) return { where: 'nichts', ids: [] };
    return { where: practice ? 'übung' : 'echt', ids: [...now.chat.page({}).waiting.map(({ id }) => `gespräch ${id}`), ...now.workbench.questions().map(({ id }) => `beleg ${id}`)] };
  } });
  const knocking = setInterval(() => { knock.tick().catch((error: unknown) => { console.error('Keine Benachrichtigung:', error instanceof Error ? error.message : ''); }); }, 30_000);
  ports.own = String(port);
  if (recording) shell?.on('message', ({ data }) => { if (typeof data !== 'string' && 'jpeg' in data) recording.picture(data.picture, data.jpeg); });
  if (recording) console.log(`Mitschnitt für die Entwicklung läuft, mit allen Daten im Klartext: ${recording.folder}`);
  if (shell) shell.postMessage({ url });
  else console.log(`Der Belegritter läuft. Öffne diese Adresse in deinem Browser:\n${url}\nBeenden mit Strg+C.`);
  const end = async () => {
    rhythm.stop();
    newVersion?.stop();
    clearInterval(knocking);
    // Vor allem anderen, damit ein entferntes Handy auch dann draußen bleibt, wenn der Rest noch dauert.
    await phones.end();
    speech.close();
    // Ein angefangener Schritt läuft zu Ende, sonst bliebe offen, ob Lexware ihn ausgeführt hat.
    live.finish();
    for (const deadline = Date.now() + 90_000; live.busy && Date.now() < deadline;) await sleep(100);
    await close();
    // Bis hierher konnte der Nutzer noch ein Handy entfernen.
    await phones.end();
    await practice?.close();
    await lexware.close();
    chat.close();
    rhythmStore.close();
    searches.close();
    shares.close();
    requests.close();
    prompts.close();
    business.close();
    company.close();
    tariff.close();
    license.close();
    ports.close();
    folders.close();
    for (const store of Object.values(stores)) store.close();
    lock.close();
    process.exit();
  };
  process.once('SIGINT', () => { void end(); });
  process.once('SIGTERM', () => { void end(); });
  shell?.on('message', ({ data }) => { if (data === 'end') void end(); else if (data === 'awake') phones.reconnect(); else if ('lexware' in data) { if ('touched' in data.lexware) (practice?.chat ?? chat).halt(); } else if ('proxy' in data) { useProxy(data.proxy); phones.reconnect(); } });
} catch (error) {
  if (shell) {
    // Die Anwendung wartet beim Beenden auf das Ende dieses Prozesses.
    shell.on('message', ({ data }) => { if (data === 'end') process.exit(1); });
    shell.postMessage({ problem: explain(error) });
  }
  console.error(explain(error));
  process.exitCode = 1;
}
