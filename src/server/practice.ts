import { explain } from '../core/words.ts';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { catalog } from '../core/catalog.ts';
import type { Foreign } from '../core/decide.ts';
import { readDocument } from '../documents/readDocument.ts';
import { lines } from '../practice/paper.ts';
import { textPdf } from '../documents/textPdf.ts';
import type { StoredFacts } from '../core/companyFacts.ts';
import type { Business, PracticeLine } from '../practice/business.ts';
import { practiceId, PracticeLexware } from '../practice/practiceLexware.ts';
import { servePractice } from '../practice/pages.ts';
import { electrician } from '../practice/story.ts';
import type { Settings } from '../settings.ts';
import { ChatStore } from '../storage/chatStore.ts';
import { FollowUpStore } from '../storage/followUpStore.ts';
import { NoteStore } from '../storage/noteStore.ts';
import { Logbook } from '../storage/logbook.ts';
import { RhythmStore } from '../storage/rhythmStore.ts';
import { PermissionStore } from '../storage/permissionStore.ts';
import { QuestionStore } from '../storage/questionStore.ts';
import { RuleStore } from '../storage/ruleStore.ts';
import { TextStore } from '../storage/textStore.ts';
import { AboutStore } from './aboutStore.ts';
import { Chat, type ChatTools } from './chat.ts';
import { LexwareWindow } from './lexwareWindow.ts';
import { watchedApi, type Live } from './live.ts';
import { Workbench } from './workbench.ts';

/** Für die Entwicklung: ein anderer erfundener Betrieb aus einer Datei. Nutzer üben immer mit demselben. */
export const practiceBusiness = async (file: string | undefined): Promise<Business> => (file ? JSON.parse(await readFile(file, 'utf8')) as Business : electrician);

export interface Practice { workbench: Workbench; chat: Chat; about: AboutStore; /** Hier liegen die Belege der Übung. */ directory: string; close(): Promise<void> }

/** Feste Kurse, erfunden wie alles hier. */
const euroFor: Record<string, number> = { USD: 0.93, CHF: 1.06, GBP: 1.15 };
const rate = async ({ currency, cents }: Foreign) => (euroFor[currency] === undefined ? undefined : Math.round(cents * euroFor[currency]));

/** Der Übungsbetrieb: derselbe Belegritter, dahinter ein nachgebautes Lexware. Er fängt jedes Mal von vorn an und merkt sich nichts. */
export async function openPractice({ business = electrician, live, visible, models, today, minds = {}, pauseMs, more }: { business?: Business; /** Der Assistent des Nutzers, wenn er einen eingerichtet hat. */ minds?: { readonly assistant?: ChatTools['assistant']; readonly name?: ChatTools['mind']; goOn?(): void }; /** Zusätzliche Umsätze, für Tests. */ more?: PracticeLine[]; live: Live; visible: Settings['visible']; models: string; today: () => string; pauseMs?: number }): Promise<Practice> {
  const directory = await mkdtemp(join(tmpdir(), 'belegritter-uebung-'));
  const inbox = join(directory, 'Belege');
  const profileDir = join(directory, 'fenster');
  const read = (file: Uint8Array) => readDocument(file, models);
  const lexware = new PracticeLexware({ business, today: today(), read, ...(pauseMs === undefined ? {} : { pauseMs }), ...(more ? { more } : {}) });
  await mkdir(inbox);
  for (const paper of business.inFolder) await writeFile(join(inbox, `${paper.supplier.split(' ')[0]}-${paper.number}.pdf`), textPdf(lines(lexware.paper(paper), business)));
  const stores = { rules: new RuleStore(':memory:'), questions: new QuestionStore(':memory:'), texts: new TextStore(':memory:'), logbook: new Logbook(':memory:'), permissions: new PermissionStore(':memory:') };
  stores.logbook.beforeWriting = () => live.mayContinue();
  stores.rules.installDefaults(catalog);
  live.forget();
  for (const rule of business.rules) stores.rules.add(rule);
  for (const { voucherId, file, text } of lexware.known()) stores.texts.put(voucherId, file, text);
  const window = new LexwareWindow({ visible, profileDir, fleeting: true }, live, (context) => servePractice(context, lexware), { ours: true });
  const workbench = new Workbench({
    ...stores, company: { own: JSON.stringify({ organizationId: practiceId, readOn: today(), facts: { legalForm: business.legalForm ?? 'Einzelunternehmen', profit: 'cash', vatDue: 'payment' } } satisfies StoredFacts) }, live, inbox, readFile: read, today, practice: true, api: watchedApi(lexware, live), page: () => window.page(), adaptTexts: () => Promise.reject(new Error('Im Übungsbetrieb gibt es keine Vorlagen.')),
    // Die Übungsbelege haben Text. Für sie braucht es keine Texterkennung.
    rate,
    checkReading: () => {}, loadReading: async () => {},
    // Hier steht jede Änderung sofort fest. Nach einem Stopp muss niemand minutenlang darauf warten.
    recovery: { pausesMs: [200], giveUpMs: 1000 },
  });
  const about = new AboutStore({ own: JSON.stringify(business.about ?? { trades: [], text: '' }) });
  const hints = new RhythmStore(':memory:');
  const chat = new Chat({ hints, about, store: new ChatStore(':memory:'), notes: new NoteStore(':memory:'), followUps: new FollowUpStore(':memory:'), workbench, live, today, get assistant() { return minds.assistant; }, get mind() { return minds.name; }, goOn: () => minds.goOn?.() });
  return {
    workbench, chat, about, directory,
    async close() {
      await window.close();
      live.forget();
      chat.close();
      for (const store of [...Object.values(stores), hints]) store.close();
      // Den Ordner mit Belegen räumt das Betriebssystem weg: Der Nutzer kann eigene Dateien hineingelegt haben.
      // Hält Chrome noch eine Datei fest, bleibt der Ordner liegen. Er enthält nur Erfundenes, und verlassen lassen muss sich die Übung immer.
      await rm(profileDir, { recursive: true, force: true, maxRetries: 5 }).catch((error: unknown) => { console.error(`Der Übungsordner ließ sich nicht löschen: ${explain(error)}`); });
    },
  };
}
