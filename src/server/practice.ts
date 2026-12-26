import { explain } from '../core/words.ts';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Said } from '../agent/chooseCommand.ts';
import type { Wish } from '../core/commands.ts';
import type { Rule } from '../core/rules.ts';
import type { SalesWish } from '../core/salesDraft.ts';
import { catalog } from '../core/catalog.ts';
import { readDocument } from '../documents/readDocument.ts';
import { lines } from '../practice/paper.ts';
import { textPdf } from '../documents/textPdf.ts';
import { PracticeLexware, type PracticeLine } from '../practice/practiceLexware.ts';
import { servePractice } from '../practice/pages.ts';
import { inFolder, rules as practiceRules } from '../practice/story.ts';
import type { Settings } from '../settings.ts';
import { ChatStore } from '../storage/chatStore.ts';
import { FollowUpStore } from '../storage/followUpStore.ts';
import { NoteStore } from '../storage/noteStore.ts';
import { Logbook } from '../storage/logbook.ts';
import { PermissionStore } from '../storage/permissionStore.ts';
import { QuestionStore } from '../storage/questionStore.ts';
import { RuleStore } from '../storage/ruleStore.ts';
import { TextStore } from '../storage/textStore.ts';
import { Chat } from './chat.ts';
import { LexwareWindow } from './lexwareWindow.ts';
import { watchedApi, type Live } from './live.ts';
import { Workbench } from './workbench.ts';

export interface Practice { workbench: Workbench; chat: Chat; close(): Promise<void> }

/** Der Übungsbetrieb: derselbe Belegritter, dahinter ein nachgebautes Lexware. Er fängt jedes Mal von vorn an und merkt sich nichts. */
export async function openPractice({ live, visible, models, today, translate, translateSales, choose, pauseMs, more }: { /** Zusätzliche Umsätze, für Tests. */ more?: PracticeLine[]; live: Live; visible: Settings['visible']; models: string; today: () => string; translate: (sentence: string, api: PracticeLexware) => Promise<Rule>; translateSales: (sentence: string) => Promise<SalesWish>; choose: (text: string, before: Said) => Promise<Wish>; pauseMs?: number }): Promise<Practice> {
  const directory = await mkdtemp(join(tmpdir(), 'belegritter-uebung-'));
  const inbox = join(directory, 'Belege');
  const profileDir = join(directory, 'fenster');
  const readFile = (file: Uint8Array) => readDocument(file, models);
  const lexware = new PracticeLexware({ today: today(), read: readFile, ...(pauseMs === undefined ? {} : { pauseMs }), ...(more ? { more } : {}) });
  await mkdir(inbox);
  await writeFile(join(inbox, 'Rabenpost.pdf'), textPdf(lines(lexware.paper(inFolder))));
  const stores = { rules: new RuleStore(':memory:'), questions: new QuestionStore(':memory:'), texts: new TextStore(':memory:'), logbook: new Logbook(':memory:'), permissions: new PermissionStore(':memory:') };
  stores.logbook.beforeWriting = () => live.mayContinue();
  stores.rules.installDefaults(catalog);
  live.forget();
  for (const rule of practiceRules) stores.rules.add(rule);
  for (const { voucherId, file, text } of lexware.known()) stores.texts.put(voucherId, file, text);
  const window = new LexwareWindow({ visible, profileDir }, live, (context) => servePractice(context, lexware), { ours: true });
  const workbench = new Workbench({
    ...stores, live, inbox, readFile, today, practice: true, api: watchedApi(lexware, live), page: () => window.page(), translate: (sentence) => translate(sentence, lexware), translateSales, adaptTexts: () => Promise.reject(new Error('Im Übungsbetrieb gibt es keine Vorlagen.')),
    // Die Übungsbelege haben Text. Für sie braucht es keine Texterkennung.
    checkReading: () => {}, loadReading: async () => {},
  });
  const chat = new Chat({ store: new ChatStore(':memory:'), notes: new NoteStore(':memory:'), followUps: new FollowUpStore(':memory:'), workbench, live, choose, today });
  return {
    workbench, chat,
    async close() {
      await window.close();
      live.forget();
      chat.close();
      for (const store of Object.values(stores)) store.close();
      // Den Ordner mit Belegen räumt das Betriebssystem weg: Der Nutzer kann eigene Dateien hineingelegt haben.
      // Hält Chrome noch eine Datei fest, bleibt der Ordner liegen. Er enthält nur Erfundenes, und verlassen lassen muss sich die Übung immer.
      await rm(profileDir, { recursive: true, force: true, maxRetries: 5 }).catch((error: unknown) => { console.error(`Der Übungsordner ließ sich nicht löschen: ${explain(error)}`); });
    },
  };
}
