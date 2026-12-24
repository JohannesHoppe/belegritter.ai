/** Startet Belegritter mit Oberfläche. Der API-Schlüssel steht in einer Datei, die BELEGRITTER_KEY_FILE nennt. */
import { mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { localModel } from '../agent/localModel.ts';
import { translateRule } from '../agent/translateRule.ts';
import { catalog } from '../core/catalog.ts';
import { checkModels } from '../documents/ocr/models.ts';
import { readDocument } from '../documents/readDocument.ts';
import { PublicApi } from '../lexware/publicApi.ts';
import { readCategories } from '../lexware/readBooks.ts';
import { defaultDatabasePath, defaultLogbookPath, defaultModelDir, parseSettings } from '../settings.ts';
import { Logbook } from '../storage/logbook.ts';
import { QuestionStore } from '../storage/questionStore.ts';
import { RuleStore } from '../storage/ruleStore.ts';
import { TextStore } from '../storage/textStore.ts';
import { serve } from './http.ts';
import { LexwareWindow } from './lexwareWindow.ts';
import { Live, watchedApi } from './live.ts';
import { Workbench } from './workbench.ts';

const env = process.env;
/** Die Verbindung zur Desktop-Hülle. Ohne sie läuft der Server für sich allein. */
const shell = (process as { parentPort?: { postMessage(message: unknown): void; once(event: 'message', listener: () => void): void } }).parentPort;
try {
  const settings = parseSettings(process.argv.slice(2));
  if (!env.BELEGRITTER_KEY_FILE) throw new Error('BELEGRITTER_KEY_FILE nennt die Datei mit deinem API-Schlüssel.');
  const key = (await readFile(env.BELEGRITTER_KEY_FILE, 'utf8')).trim();
  const path = env.BELEGRITTER_DATENBANK ?? defaultDatabasePath();
  const logPath = env.BELEGRITTER_LOGBUCH ?? defaultLogbookPath();
  for (const p of [path, logPath]) await mkdir(dirname(p), { recursive: true, mode: 0o700 });
  const live = new Live();
  const publicApi = new PublicApi(key);
  const lexware = new LexwareWindow(settings, live);
  const rules = new RuleStore(path);
  rules.installDefaults(catalog);
  const stores = { rules, questions: new QuestionStore(path), texts: new TextStore(path), logbook: new Logbook(logPath) };
  const models = env.BELEGRITTER_MODELLE ?? defaultModelDir();
  const workbench = new Workbench({
    ...stores, live, api: watchedApi(publicApi, live), page: () => lexware.page(), checkReading: () => checkModels(models), readFile: (file) => readDocument(file, models),
    translate: async (sentence) => translateRule(sentence, await readCategories(publicApi), localModel(env.BELEGRITTER_MODELL_URL ?? 'http://127.0.0.1:11434/v1', env.BELEGRITTER_MODELL ?? 'gemma3')),
    today: () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date()),
  });
  await workbench.start();
  const { url, close } = await serve({ workbench, live, assets: join(import.meta.dirname, '..', '..', 'app', 'dist', 'browser') });
  if (shell) shell.postMessage({ url });
  else console.log(`Belegritter läuft. Öffne diese Adresse in deinem Browser:\n${url}\nBeenden mit Strg+C.`);
  const end = async () => {
    // Ein angefangener Schritt läuft zu Ende, sonst bliebe offen, ob Lexware ihn ausgeführt hat.
    live.stop();
    for (const deadline = Date.now() + 90_000; live.busy && Date.now() < deadline;) await sleep(100);
    await close();
    await lexware.close();
    for (const store of Object.values(stores)) store.close();
    process.exit();
  };
  process.once('SIGINT', () => { void end(); });
  process.once('SIGTERM', () => { void end(); });
  shell?.once('message', () => { void end(); });
} catch (error) {
  if (shell) shell.postMessage({ problem: (error as Error).message });
  console.error((error as Error).message);
  process.exitCode = 1;
}
