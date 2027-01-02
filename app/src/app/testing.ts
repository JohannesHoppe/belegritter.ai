import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { Activity, ChatPage, LiveEvent, Overview, QuestionRow, Stage } from '@protocol';
import type { Type } from '@angular/core';
import { provideRouter } from '@angular/router';
import { EVENT_SOURCE } from './data/api';
import { ON_PHONE } from './phone/on-phone';
import { Books } from './data/books';
import { Live } from './data/live';
import { provideUiIcons } from './ui/icons';

/** Attrappe des Ereignisstroms; der Test spielt den Server. */
export class FakeEvents {
  onopen: (() => void) | null = null;
  onmessage: ((message: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  readyState = 1;
  closed = false;

  close(): void {
    this.closed = true;
  }

  send(event: LiveEvent): void {
    this.onmessage?.({ data: JSON.stringify(event) });
  }

  activity(activity: Partial<Activity>): void {
    this.send({
      type: 'activity',
      activity: { works: [], steps: [], browserOpen: false, ...activity },
    });
  }
}

export const RUNNING: NonNullable<Activity['running']> = {
  job: 'bookReceipts',
  startedAt: '2026-03-12T18:00:00Z',
  stopping: false,
};

const NO_OUTLOOK = { read: false, costs: [], monthlyCents: 0, otherCents: 0, dueCents: 0 };
export const NO_CHAT: ChatPage = {
  waiting: [],
  messages: [],
  more: false,
  thinking: false,
  ideas: [
    { press: 'openQuestions', text: 'Was liegt an?' },
    { press: 'openInvoices', text: 'Wer schuldet mir Geld?' },
  ],
};

/** Diese Listen lädt das Handy erst, wenn eine Seite sie zeigt. */
const LATER = ['receipts', 'transactions', 'rules', 'suggestions', 'notes', 'reports', 'log'];
const LISTS = [
  'inbox',
  'mail',
  'phones',
  'assistant',
  'receipts',
  'questions',
  'transactions',
  'rules',
  'suggestions',
  'reports',
  'log',
  'chat',
  'notes',
  'followUps',
] as const;

/** Verbindet die Oberfläche mit einem gespielten Server und beantwortet das erste Laden. */
export function connect(stage: Stage, questions: QuestionRow[] = [], onPhone = false) {
  const sources: FakeEvents[] = [];
  TestBed.configureTestingModule({
    providers: [
      provideUiIcons(),
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: ON_PHONE, useValue: onPhone },
      {
        provide: EVENT_SOURCE,
        useValue: () => {
          const source = new FakeEvents();
          sources.push(source);
          return source as unknown as EventSource;
        },
      },
    ],
  });
  const http = TestBed.inject(HttpTestingController);
  const live = TestBed.inject(Live);
  live.connect();
  const [events] = sources;
  if (!events) throw new Error('Kein Ereignisstrom geöffnet');
  events.onopen?.();
  http.expectOne('/api/overview').flush(overviewOf(stage, questions.length));
  for (const list of LISTS.filter((l) => !onPhone || ![...LATER, 'phones'].includes(l))) {
    http
      .expectOne(`/api/${list}`)
      .flush(
        list === 'questions'
          ? questions
          : list === 'inbox'
            ? { folder: '/Belege', waiting: [] }
            : list === 'mail' || list === 'assistant'
              ? { state: 'off' }
              : list === 'phones'
                ? { state: 'unavailable' }
                : list === 'reports'
                  ? { invoices: [], months: [], outlook: NO_OUTLOOK }
                  : list === 'chat'
                    ? NO_CHAT
                    : [],
      );
  }
  /** Der Server meldet, dass sich etwas geändert hat, und antwortet auf die Nachfrage. */
  const serve = (
    what: (typeof LISTS)[number] | 'overview',
    answer: object | null,
    how?: { status: number; statusText: string },
  ) => {
    events.send({ type: 'changed', what: [what] });
    http.expectOne({ method: 'GET', url: `/api/${what}` }).flush(answer, how);
  };
  return { live, http, events, serve, sources, books: TestBed.inject(Books) };
}

export function find<T extends HTMLElement = HTMLElement>(testId: string): T | null {
  return document.querySelector<T>(`[data-testid="${testId}"]`);
}

/** Wie `find`, für Elemente, die da sein müssen. */
export function get<T extends HTMLElement = HTMLElement>(testId: string): T {
  const element = find<T>(testId);
  if (!element) throw new Error(`Nicht gefunden: ${testId}`);
  return element;
}

/** Tippt in ein Feld. */
export function type(testId: string, text: string): HTMLInputElement | HTMLTextAreaElement {
  const field = get<HTMLInputElement | HTMLTextAreaElement>(testId);
  field.value = text;
  field.dispatchEvent(new Event('input'));
  return field;
}

/** Zeigt eine Fläche so, wie sie im Programm stünde, und wartet, bis sie fertig ist. */
export async function mount<T>(component: Type<T>): Promise<ComponentFixture<T>> {
  const fixture = TestBed.createComponent(component);
  document.body.append(fixture.nativeElement);
  await settle(fixture);
  return fixture;
}

/** Lässt offene Promises zu Ende laufen und wartet dann, bis die Ansicht steht. */
export async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
}

export function overviewOf(stage: Overview['stage'], questions = 0): Overview {
  return {
    stage,
    companyName: 'Elektro Markus',
    signedIn: true,
    transactionsRead: true,
    toPay: { count: 0, cents: 0, names: [], rests: [], untraced: [] },
    canRead: true,
    open: { receipts: 1, questions, transactions: 2, left: 0 },
    done: { receipts: 0, transactions: 0 },
    missing: [],
    late: { rows: [] },
    paidTwice: [],
  };
}
