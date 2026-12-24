import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Rule } from '../core/rules.ts';
import type { SalesWish } from '../core/salesDraft.ts';
import { catalog } from '../core/catalog.ts';
import { readDocument } from '../documents/readDocument.ts';
import { lines, toPdf } from '../practice/paper.ts';
import { PracticeLexware } from '../practice/practiceLexware.ts';
import { servePractice } from '../practice/pages.ts';
import { inFolder, rules as practiceRules } from '../practice/story.ts';
import type { Settings } from '../settings.ts';
import { Logbook } from '../storage/logbook.ts';
import { QuestionStore } from '../storage/questionStore.ts';
import { RuleStore } from '../storage/ruleStore.ts';
import { TextStore } from '../storage/textStore.ts';
import { LexwareWindow } from './lexwareWindow.ts';
import { watchedApi, type Live } from './live.ts';
import { Workbench } from './workbench.ts';

export interface Practice { workbench: Workbench; close(): Promise<void> }

/** Der Übungsbetrieb: derselbe Belegritter, dahinter ein nachgebautes Lexware. Er fängt jedes Mal von vorn an und merkt sich nichts. */
export async function openPractice({ live, visible, models, today, translate, translateSales, pauseMs }: { live: Live; visible: Settings['visible']; models: string; today: () => string; translate: (sentence: string, api: PracticeLexware) => Promise<Rule>; translateSales: (sentence: string) => Promise<SalesWish>; pauseMs?: number }): Promise<Practice> {
  const directory = await mkdtemp(join(tmpdir(), 'belegritter-uebung-'));
  const inbox = join(directory, 'Belege');
  const profileDir = join(directory, 'fenster');
  const readFile = (file: Uint8Array) => readDocument(file, models);
  const lexware = new PracticeLexware({ today: today(), read: readFile, ...(pauseMs === undefined ? {} : { pauseMs }) });
  await mkdir(inbox);
  await writeFile(join(inbox, 'Rabenpost.pdf'), toPdf(lines(lexware.paper(inFolder))));
  const stores = { rules: new RuleStore(':memory:'), questions: new QuestionStore(':memory:'), texts: new TextStore(':memory:'), logbook: new Logbook(':memory:') };
  stores.rules.installDefaults(catalog);
  for (const rule of practiceRules) stores.rules.add(rule);
  for (const { voucherId, file, text } of lexware.known()) stores.texts.put(voucherId, file, text);
  const window = new LexwareWindow({ visible, profileDir }, live, (context) => servePractice(context, lexware));
  const workbench = new Workbench({
    ...stores, live, inbox, readFile, today, practice: true, api: watchedApi(lexware, live), page: () => window.page(), translate: (sentence) => translate(sentence, lexware), translateSales,
    // Die Übungsbelege haben Text. Für sie braucht es keine Texterkennung.
    checkReading: () => {}, loadReading: async () => {},
  });
  return {
    workbench,
    async close() {
      await window.close();
      for (const store of Object.values(stores)) store.close();
      // Den Ordner mit Belegen räumt das Betriebssystem weg: Der Nutzer kann eigene Dateien hineingelegt haben.
      await rm(profileDir, { recursive: true, force: true, maxRetries: 5 });
    },
  };
}
