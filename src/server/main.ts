/** Startet Belegritter mit Oberfläche. Den API-Schlüssel verwahrt die Desktop-Hülle; ohne sie kann BELEGRITTER_KEY_FILE eine Datei nennen, in der er steht. */
import { explain } from '../core/words.ts';
import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chooseCommand, type Said } from '../agent/chooseCommand.ts';
import { localChoices, localModel, usualServers, withRoom } from '../agent/localModel.ts';
import { translateRule } from '../agent/translateRule.ts';
import { loadImprint } from '../portals/website.ts';
import { assistantWith } from '../agent/assistant.ts';
import { readerWith } from '../agent/readReceipt.ts';
import { fixedMind, nameOf, readsFiles, thinkingWith, type Mind } from '../agent/providers.ts';
import { adaptTexts } from '../agent/adaptTexts.ts';
import { translateSales as readSales } from '../agent/translateSales.ts';
import { catalog } from '../core/catalog.ts';
import { dayOf } from '../core/day.ts';
import { loadModels } from '../documents/ocr/loadModels.ts';
import { checkModels } from '../documents/ocr/models.ts';
import { readDocument } from '../documents/readDocument.ts';
import { PublicApi } from '../lexware/publicApi.ts';
import { readCategories } from '../lexware/readBooks.ts';
import { defaultInbox, defaultModelDir, parseSettings, recordingDir, storagePaths } from '../settings.ts';
import { ChatStore } from '../storage/chatStore.ts';
import { readGoogleApp } from '../mail/googleApp.ts';
import { MailStore } from '../storage/mailStore.ts';
import { PromptStore } from '../storage/promptStore.ts';
import { RequestStore } from '../storage/requestStore.ts';
import { Thinker, type Helper } from './thinker.ts';
import { Aliases } from '../core/aliases.ts';
import type { Veil } from '../agent/sentence.ts';
import { FollowUpStore } from '../storage/followUpStore.ts';
import { NoteStore } from '../storage/noteStore.ts';
import { holdLock } from '../storage/lock.ts';
import { Logbook } from '../storage/logbook.ts';
import { PermissionStore } from '../storage/permissionStore.ts';
import { QuestionStore } from '../storage/questionStore.ts';
import { RhythmStore } from '../storage/rhythmStore.ts';
import { RuleStore } from '../storage/ruleStore.ts';
import { TextStore } from '../storage/textStore.ts';
import { fileStore, shellStore, type Shell } from './accessStore.ts';
import { Chat } from './chat.ts';
import { Connection } from './connection.ts';
import { serve } from './http.ts';
import { LexwareWindow } from './lexwareWindow.ts';
import { Busy, Live, watchedApi } from './live.ts';
import { openPractice, type Practice } from './practice.ts';
import { Postbox } from './postbox.ts';
import { Rhythm } from './rhythm.ts';
import { Workbench } from './workbench.ts';

const env = process.env;
/** Die Verbindung zur Desktop-Hülle. Ohne sie läuft der Server für sich allein. */
const shell = (process as { parentPort?: Shell }).parentPort;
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
  const lexware = new LexwareWindow(settings, live, recording?.prepare);
  const rules = new RuleStore(path);
  rules.installDefaults(catalog);
  const logbook = new Logbook(logPath);
  logbook.beforeWriting = () => live.mayContinue();
  const stores = { rules: watch(rules, 'rules'), questions: watch(new QuestionStore(path), 'questions'), texts: watch(new TextStore(path), 'texts'), logbook: watch(logbook, 'logbook'), permissions: watch(new PermissionStore(path), 'permissions') };
  const models = env.BELEGRITTER_MODELLE ?? defaultModelDir();
  const today = () => dayOf();
  const model = localModel(env.BELEGRITTER_MODELL_URL ?? 'http://127.0.0.1:11434/v1', env.BELEGRITTER_MODELL ?? 'gemma3', recording && ((talk) => { recording.note('model', talk); }));
  const localServers = env.BELEGRITTER_MODELL_URL ? [env.BELEGRITTER_MODELL_URL] : usualServers;
  const requests = new RequestStore(path), prompts = new PromptStore(path);
  const thinker = new Thinker({
    access, requests, prompts, today, fixed: fixedMind(env), local: { choices: () => localChoices(localServers), withRoom }, changed: () => live.send({ type: 'changed', what: ['assistant', 'questions'] }),
    build: (mind, ledger) => {
      const minded = (purpose: string) => thinkingWith(mind, { ledger: ledger(purpose), steadily: (ask, troubleOf) => live.steadily(ask, troubleOf), overhear: recording && ((talk) => { recording.note('model', talk); }) });
      return { helper: minded('Satz verstehen'), assistant: assistantWith(minded('Gespräch'), () => prompts.own), ...(readsFiles(mind) ? { reader: readerWith(minded('Beleg lesen'), nameOf(mind).model) } : {}) };
    },
  });
  const translate = async (sentence: string, api: Pick<PublicApi, 'get'>) => translateRule(sentence, await readCategories(api), model);
  /** Ist ein Assistent eingerichtet, versteht sein Modell auch kurze Sätze, sonst das kleine auf diesem Rechner. Namen von Personen gehen dabei nur als Platzhalter hinaus. */
  const understand = async <T>(work: (model: Helper, veil?: Veil) => Promise<T>): Promise<T> => {
    const { helper } = thinker;
    if (!helper) return work(model);
    const aliases = new Aliases();
    aliases.learn(await workbench.names());
    return work(helper, { hide: (t) => aliases.hide(t), show: (t) => aliases.show(t) });
  };
  const { translateSales, choose, readFile } = watch({
    translateSales: (sentence: string) => readSales(sentence, model),
    choose: (text: string, before: Said) => chooseCommand(text, before, model),
    readFile: (file: Uint8Array) => readDocument(file, models),
  }, 'local');
  const searches = new MailStore(path);
  const postbox = new Postbox({ app: await readGoogleApp(env.BELEGRITTER_GOOGLE), access, searches, changed: () => live.send({ type: 'changed', what: ['mail'] }) });
  const workbench = watch(new Workbench({
    ...stores, mail: { postbox, searches }, live, inbox: env.BELEGRITTER_ORDNER ?? (settings.trial ? `${defaultInbox()}-Testkonto` : defaultInbox()), api: watchedApi(watch(publicApi, 'lexware'), live), page: () => lexware.page(), aside: (work) => lexware.aside(work), checkReading: () => checkModels(models),
    loadReading: () => loadModels(models, { mayContinue: () => live.mayContinue(), step: (_file, position, count, work) => live.step('local', `Ich lade die Texterkennung, Teil ${position} von ${count}.`, work) }),
    /* Nur solange der Nutzer den Assistenten eingeschaltet hat. */ get reader() { return thinker.reader; }, get mind() { return thinker.name; },
    readFile, ...(recording ? { note: recording.note } : {}),
    translate: async (sentence) => { const categories = await readCategories(publicApi); return understand((m, veil) => translateRule(sentence, categories, m, veil)); },
    translateSales: (sentence) => (thinker.helper ? understand((m, veil) => readSales(sentence, m, veil)) : translateSales(sentence)), adaptTexts: (adaption) => understand((m, veil) => adaptTexts(adaption, m, veil)), today, loadImprint,
  }), 'workbench');
  const chat = watch(new Chat({ store: new ChatStore(path), notes: new NoteStore(path), followUps: new FollowUpStore(path), workbench, live, choose, today, get mind() { return thinker.name; }, /* Der Nutzer kann ihn jederzeit ein- und ausschalten. */ get assistant() { return thinker.assistant; } }), 'chat');
  let practice: Practice | undefined;
  live.tell = (text) => { (practice?.chat ?? chat).tell({ text }); };
  const connection = new Connection(access, publicApi, () => workbench.start(), {
    async begin() {
      const opened = await openPractice({ live, visible: settings.visible, models, today, translate, translateSales, choose });
      await opened.workbench.start();
      practice = opened;
    },
    async end() {
      if (live.busy) throw new Busy();
      await practice?.close();
      practice = undefined;
    },
  }, stores.permissions);
  // Tests stellen den Takt mit 0 ab, damit ihnen nichts dazwischenkommt.
  const everyMs = Number(env.BELEGRITTER_TAKT_MINUTEN ?? 60) * 60_000;
  const rhythmStore = new RhythmStore(path);
  const rhythm = new Rhythm({ store: rhythmStore, chat, live, everyMs, workbench: () => (connection.ready && !practice ? workbench : undefined) });
  if (everyMs > 0) rhythm.start();
  // Das Fenster soll sofort da sein. Die Oberfläche fragt nach dem Stand und wartet so lange.
  void connection.open();
  void postbox.open();
  void thinker.open();
  const { url, close } = await serve({ connection, postbox, thinker, workbench: () => practice?.workbench ?? workbench, chat: () => practice?.chat ?? chat, live, assets: join(import.meta.dirname, '..', '..', 'app', 'dist', 'browser'), ...(recording ? {
    remark: (remark) => { recording.note('remark', { ...remark }); },
    // Ein Bild der eigenen Oberfläche kann nur die Desktop-Hülle machen.
    seen: (seen) => { const nr = recording.ui({ ...seen }); if (seen.did === 'text') shell?.postMessage({ picture: nr }); },
  } : {}) });
  if (recording) shell?.on('message', ({ data }) => { if (data !== 'end' && 'jpeg' in data) recording.picture(data.picture, data.jpeg); });
  if (recording) console.log(`Mitschnitt für die Entwicklung läuft, mit allen Daten im Klartext: ${recording.folder}`);
  if (shell) shell.postMessage({ url });
  else console.log(`Der Belegritter läuft. Öffne diese Adresse in deinem Browser:\n${url}\nBeenden mit Strg+C.`);
  const end = async () => {
    rhythm.stop();
    // Ein angefangener Schritt läuft zu Ende, sonst bliebe offen, ob Lexware ihn ausgeführt hat.
    live.finish();
    for (const deadline = Date.now() + 90_000; live.busy && Date.now() < deadline;) await sleep(100);
    await close();
    await practice?.close();
    await lexware.close();
    chat.close();
    rhythmStore.close();
    searches.close();
    requests.close();
    for (const store of Object.values(stores)) store.close();
    lock.close();
    process.exit();
  };
  process.once('SIGINT', () => { void end(); });
  process.once('SIGTERM', () => { void end(); });
  shell?.on('message', ({ data }) => { if (data === 'end') void end(); });
} catch (error) {
  if (shell) shell.postMessage({ problem: explain(error) });
  console.error(explain(error));
  process.exitCode = 1;
}
