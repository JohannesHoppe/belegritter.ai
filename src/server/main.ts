/** Startet Belegritter mit Oberfläche. Den API-Schlüssel verwahrt die Desktop-Hülle; ohne sie kann BELEGRITTER_KEY_FILE eine Datei nennen, in der er steht. */
import { mkdir } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chooseCommand, type Said } from '../agent/chooseCommand.ts';
import { localModel } from '../agent/localModel.ts';
import { translateRule } from '../agent/translateRule.ts';
import { translateSales as readSales } from '../agent/translateSales.ts';
import { catalog } from '../core/catalog.ts';
import { loadModels } from '../documents/ocr/loadModels.ts';
import { checkModels } from '../documents/ocr/models.ts';
import { readDocument } from '../documents/readDocument.ts';
import { PublicApi } from '../lexware/publicApi.ts';
import { readCategories } from '../lexware/readBooks.ts';
import { defaultDatabasePath, defaultInbox, defaultLogbookPath, defaultModelDir, parseSettings } from '../settings.ts';
import { ChatStore } from '../storage/chatStore.ts';
import { NoteStore } from '../storage/noteStore.ts';
import { Logbook } from '../storage/logbook.ts';
import { QuestionStore } from '../storage/questionStore.ts';
import { RuleStore } from '../storage/ruleStore.ts';
import { TextStore } from '../storage/textStore.ts';
import { fileStore, shellStore, type Shell } from './accessStore.ts';
import { Chat } from './chat.ts';
import { Connection } from './connection.ts';
import { serve } from './http.ts';
import { LexwareWindow } from './lexwareWindow.ts';
import { Busy, Live, watchedApi } from './live.ts';
import { openPractice, type Practice } from './practice.ts';
import { Workbench } from './workbench.ts';

const env = process.env;
/** Die Verbindung zur Desktop-Hülle. Ohne sie läuft der Server für sich allein. */
const shell = (process as { parentPort?: Shell }).parentPort;
try {
  const settings = parseSettings(process.argv.slice(2));
  const access = shell && !env.BELEGRITTER_KEY_FILE ? shellStore(shell) : fileStore(env.BELEGRITTER_KEY_FILE);
  const own = (path: string) => settings.trial ? join(dirname(path), 'testkonto', basename(path)) : path;
  const path = env.BELEGRITTER_DATENBANK ?? own(defaultDatabasePath());
  const logPath = env.BELEGRITTER_LOGBUCH ?? own(defaultLogbookPath());
  for (const p of [path, logPath]) await mkdir(dirname(p), { recursive: true, mode: 0o700 });
  const live = new Live();
  const publicApi = new PublicApi('');
  const lexware = new LexwareWindow(settings, live);
  const rules = new RuleStore(path);
  rules.installDefaults(catalog);
  const stores = { rules, questions: new QuestionStore(path), texts: new TextStore(path), logbook: new Logbook(logPath) };
  const models = env.BELEGRITTER_MODELLE ?? defaultModelDir();
  const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
  const model = localModel(env.BELEGRITTER_MODELL_URL ?? 'http://127.0.0.1:11434/v1', env.BELEGRITTER_MODELL ?? 'gemma3');
  const translate = async (sentence: string, api: Pick<PublicApi, 'get'>) => translateRule(sentence, await readCategories(api), model);
  const translateSales = (sentence: string) => readSales(sentence, model);
  const choose = (text: string, before: Said) => chooseCommand(text, before, model);
  const workbench = new Workbench({
    ...stores, live, inbox: env.BELEGRITTER_ORDNER ?? (settings.trial ? `${defaultInbox()}-Testkonto` : defaultInbox()), api: watchedApi(publicApi, live), page: () => lexware.page(), checkReading: () => checkModels(models),
    loadReading: () => loadModels(models, { mayContinue: () => live.mayContinue(), step: (_file, position, count, work) => live.step('local', `Ich lade die Texterkennung, Teil ${position} von ${count}.`, work) }),
    readFile: (file) => readDocument(file, models),
    translate: (sentence) => translate(sentence, publicApi), translateSales, today,
  });
  const chat = new Chat({ store: new ChatStore(path), notes: new NoteStore(path), workbench, live, choose, today });
  let practice: Practice | undefined;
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
  });
  // Das Fenster soll sofort da sein. Die Oberfläche fragt nach dem Stand und wartet so lange.
  void connection.open();
  const { url, close } = await serve({ connection, workbench: () => practice?.workbench ?? workbench, chat: () => practice?.chat ?? chat, live, assets: join(import.meta.dirname, '..', '..', 'app', 'dist', 'browser') });
  if (shell) shell.postMessage({ url });
  else console.log(`Belegritter läuft. Öffne diese Adresse in deinem Browser:\n${url}\nBeenden mit Strg+C.`);
  const end = async () => {
    // Ein angefangener Schritt läuft zu Ende, sonst bliebe offen, ob Lexware ihn ausgeführt hat.
    live.stop();
    for (const deadline = Date.now() + 90_000; live.busy && Date.now() < deadline;) await sleep(100);
    await close();
    await practice?.close();
    await lexware.close();
    chat.close();
    for (const store of Object.values(stores)) store.close();
    process.exit();
  };
  process.once('SIGINT', () => { void end(); });
  process.once('SIGTERM', () => { void end(); });
  shell?.on('message', ({ data }) => { if (data === 'end') void end(); });
} catch (error) {
  if (shell) shell.postMessage({ problem: (error as Error).message });
  console.error((error as Error).message);
  process.exitCode = 1;
}
