/** Belege abarbeiten auf der Kommandozeile. Ohne „buchen“ ändert sich in Lexware nichts. */
import { mkdir, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { catalog } from './core/catalog.ts';
import { dayOf } from './core/day.ts';
import { checkModels } from './documents/ocr/models.ts';
import { readDocument } from './documents/readDocument.ts';
import { mealLimits } from './core/businessMeal.ts';
import { acceptProposal, needsMeal, processReceipts, type Flow } from './flow/processReceipts.ts';
import { proposal, showEntry, showResult, subject } from './flow/showReceipts.ts';
import { resolveOpen } from './lexware/bookVoucher.ts';
import { PublicApi } from './lexware/publicApi.ts';
import { defaultModelDir, storagePaths } from './settings.ts';
import { Logbook } from './storage/logbook.ts';
import { holdLock } from './storage/lock.ts';
import { checkMayWrite } from './storage/permissionStore.ts';
import { QuestionStore } from './storage/questionStore.ts';
import { RuleStore } from './storage/ruleStore.ts';
import { TextStore } from './storage/textStore.ts';

const usage = `So geht es:
  npm run belege -- vorschau   Zeigt, was ich mit den ungeprüften Belegen täte. Ändert nichts.
  npm run belege -- buchen     Bucht Eindeutiges und merkt sich Rückfragen.
  npm run belege -- fragen     Geht die offenen Rückfragen mit dir durch.
  npm run belege -- logbuch    Zeigt, was ich in Lexware geändert habe.
Der API-Schlüssel steht in einer Datei, die BELEGRITTER_KEY_FILE nennt. Mit --testkonto gelten eigene Regeln und ein eigenes Logbuch.`;

/** Alles außer ja, selbst und später fragt nach; ein Ende der Eingabe heißt später. */
export async function goThroughQuestions(flow: Pick<Flow, 'api' | 'questions' | 'logbook'>, ask: (question: string) => Promise<string | undefined>, show: (text: string) => void): Promise<void> {
  const open = flow.questions.open();
  if (open.length === 0) return show('Keine offenen Rückfragen.');
  for (const question of open) {
    const { id, receipt, decision } = question;
    show(`\n${subject(receipt)}\n${decision.questions.map((q) => `  ${q.message}`).join('\n')}\n  Vorschlag: ${proposal(decision)}`);
    const choices = decision.shares.length > 0 && receipt.supplier ? ['ja', 'selbst', 'später'] : ['selbst', 'später'];
    let answer: string | undefined;
    do answer = (await ask(`${choices.join(' / ')}? `))?.trim().toLowerCase();
    while (answer !== undefined && !choices.includes(answer));
    if (answer === undefined) return;
    if (answer === 'selbst') show(flow.questions.answer(id, { kind: 'leave', device: 'desktop' }) ? 'Gut, darum kümmerst du dich in Lexware.' : 'Diese Frage ist schon erledigt.');
    if (answer !== 'ja') continue;
    const meal = needsMeal(decision) ? { occasion: (await ask(`Anlass (höchstens ${mealLimits.occasion} Zeichen)? `) ?? '').slice(0, mealLimits.occasion), guests: (await ask(`Teilnehmer (höchstens ${mealLimits.guests} Zeichen)? `) ?? '').slice(0, mealLimits.guests) } : undefined;
    if (meal && !(meal.occasion.trim() && meal.guests.trim())) { show('Ohne Anlass und Teilnehmer buche ich das Essen nicht.'); continue; }
    try {
      const booking = await acceptProposal(flow, question, 'desktop', meal);
      show(!booking ? 'Diese Frage ist schon erledigt.' : booking.outcome === 'done' ? 'Gebucht und nachgesehen.' : `${booking.outcome === 'failed' ? 'Nicht gebucht' : 'Unklar, ob gebucht'}: ${booking.detail}`);
    } catch (error) {
      show(`${(error as Error).message} Ich frage beim nächsten Durchgang wieder.`);
    }
  }
}

if (import.meta.main) {
  const [command = '', ...options] = process.argv.slice(2);
  const trial = options.includes('--testkonto');
  const { database: path, logbook: logPath } = storagePaths(trial);
  const open: { close(): void }[] = [];
  const keep = <T extends { close(): void }>(store: T): T => { open.push(store); return store; };
  try {
    if (options.some((o) => o !== '--testkonto') || !['vorschau', 'buchen', 'fragen', 'logbuch'].includes(command)) throw new Error(usage);
    for (const file of [path, logPath]) await mkdir(dirname(file), { recursive: true, mode: 0o700 });
    const logbook = keep(new Logbook(logPath));
    if (command === 'logbuch') console.log(logbook.list().map(showEntry).join('\n') || 'Ich habe in Lexware noch nichts geändert.');
    else {
      const keyFile = process.env.BELEGRITTER_KEY_FILE;
      if (!keyFile) throw new Error(usage);
      const api = new PublicApi((await readFile(keyFile, 'utf8')).trim());
      const write = command !== 'vorschau';
      if (write) {
        keep(holdLock(path));
        checkMayWrite(path, (await api.get<{ organizationId: string }>('/profile')).organizationId);
        for (const { entry, outcome } of await resolveOpen(api, logbook)) console.log(`Logbucheintrag ${entry} nachgeprüft: ${outcome === 'done' ? 'gebucht' : outcome === 'failed' ? 'nicht gebucht' : 'weiter unklar, bitte in Lexware ansehen'}.`);
      }
      const rules = keep(new RuleStore(path));
      rules.installDefaults(catalog);
      const questions = keep(new QuestionStore(path));
      if (command === 'fragen') {
        const terminal = createInterface({ input: process.stdin, output: process.stdout });
        const ended = new Promise<undefined>((resolve) => terminal.once('close', () => resolve(undefined)));
        await goThroughQuestions({ api, questions, logbook }, (q) => Promise.race([terminal.question(q), ended]), console.log);
        terminal.close();
      } else {
        const models = process.env.BELEGRITTER_MODELLE ?? defaultModelDir();
        checkModels(models);
        const results = await processReceipts({
          api, rules, questions, logbook, texts: keep(new TextStore(path)), readFile: (file) => readDocument(file, models),
          today: dayOf(),
        }, { write, report: (r) => console.log(showResult(r)) });
        const clear = results.filter((r) => r.decision.action === 'book').length;
        console.log(results.length === 0 ? 'Keine ungeprüften Belege.' : `\n${results.length} Belege, davon ${clear} eindeutig und ${results.length - clear} mit Rückfrage.`);
      }
    }
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  } finally {
    for (const store of open) store.close();
  }
}
