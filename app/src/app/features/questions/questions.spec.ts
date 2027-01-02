import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { describe, expect, it } from 'vitest';
import type { QuestionRow, Stage } from '@protocol';
import { connect, find, get, RUNNING, settle, type } from '../../testing';
import { Talk } from '../../data/talk';
import { QuestionsPage } from './questions';

const QUESTIONS: QuestionRow[] = [
  {
    id: 1,
    receipt: 'b1',
    askedAt: '2026-03-12T18:00:00Z',
    supplier: 'Steuerbüro Federkiel',
    grossCents: 238000,
    doubts: ['Der Betrag ist viel höher als sonst.'],
    proposal: [{ category: 'Buchführungskosten', grossCents: 238000, taxPercent: 19 }],
  },
  {
    id: 2,
    receipt: 'b2',
    askedAt: '2026-03-12T18:01:00Z',
    supplier: 'Unbekannt',
    doubts: ['Nicht lesbar.'],
  },
];

async function render(stage: Stage = 'work', questions = QUESTIONS) {
  const server = connect(stage, questions);
  const fixture = TestBed.createComponent(QuestionsPage);
  document.body.append(fixture.nativeElement);
  await fixture.whenStable();
  return { ...server, settle: () => settle(fixture) };
}

const shown = () => get('question').textContent;
const disabled = (id: string) => get<HTMLButtonElement>(id).disabled;

describe('Rückfragen', () => {
  it('zeigt eine Frage mit Zweifel und Vorschlag', async () => {
    await render();
    expect(document.querySelectorAll('[data-testid="question"]')).toHaveLength(1);
    expect(shown()).toContain('Der Betrag ist viel höher als sonst.');
    expect(get('proposal').textContent).toContain('Buchführungskosten');
  });

  it('sagt, wenn im Gespräch schon ein Vorschlag zu diesem Beleg wartet', async () => {
    const { settle } = await render();
    expect(find('in-chat')).toBeNull();
    TestBed.inject(Talk).waiting.set([
      {
        id: 7,
        at: '2026-03-12T18:00:00Z',
        by: 'ritter',
        text: 'Soll ich diesen Beleg so buchen?',
        show: [{ kind: 'document', id: 'b1', label: 'Steuerbüro Federkiel' }],
      },
    ]);
    await settle();
    expect(get('in-chat').textContent).toContain('Im Gespräch wartet schon ein Vorschlag');
  });

  it('zeigt die Posten nur, wenn es mehrere sind', async () => {
    const positions = [
      { text: 'Diesel', grossCents: 8240, taxPercent: 19 },
      { text: 'Kaffee', grossCents: 1390, taxPercent: 19 },
    ];
    await render('work', [{ ...QUESTIONS[0], positions } as QuestionRow]);
    expect(get('positions').textContent).toMatch(/Diesel.*82,40.*Kaffee.*13,90/s);
  });

  it('wartet nach dem Ja, bis gebucht ist, und zeigt dann die nächste', async () => {
    const { http, settle } = await render();
    get('answer-book').click();
    await settle();
    expect(disabled('answer-book')).toBe(true);
    expect(disabled('answer-leave')).toBe(true);
    expect(shown()).toContain('Steuerbüro Federkiel');

    const request = http.expectOne('/api/questions/1');
    expect(request.request.body).toEqual({ answer: 'book' });
    request.flush(null);
    await settle();
    expect(shown()).toContain('Unbekannt');
  });

  it('ein Geschäftsessen lässt sich erst mit Anlass und Teilnehmern buchen', async () => {
    const { http, settle } = await render(
      'work',
      QUESTIONS.slice(0, 1).map((q): QuestionRow => ({ ...q, needsMeal: true })),
    );
    expect(disabled('answer-book')).toBe(true);
    expect(get('blocked-reason').textContent).toContain('Anlass und Teilnehmer');
    for (const [id, text] of [
      ['meal-occasion', 'Folgeauftrag'],
      ['meal-guests', 'Morgenstern, Ritterberg '],
    ] as const) {
      get<HTMLInputElement>(id).value = text;
      get(id).dispatchEvent(new Event('input'));
    }
    await settle();
    get('answer-book').click();
    expect(http.expectOne('/api/questions/1').request.body).toEqual({
      answer: 'book',
      meal: { occasion: 'Folgeauftrag', guests: 'Morgenstern, Ritterberg' },
    });
  });

  it('ein schlecht gelesener Beleg geht nur nach dem Ja hinaus und steht danach neu gelesen da', async () => {
    const unread: QuestionRow = { ...QUESTIONS[1], maySend: true };
    const { http, settle } = await render('work', [unread, QUESTIONS[0]]);
    expect(get('send').textContent).toContain('schicke ich die Datei an');
    get('send-receipt').click();
    await settle();
    expect(disabled('send-receipt')).toBe(true);
    const request = http.expectOne('/api/reading/2');
    expect(request.request.body).toEqual({ agreed: true });
    request.flush({ question: 9 });
    await settle();
    http
      .expectOne('/api/questions')
      .flush([QUESTIONS[0], { ...unread, id: 9, maySend: undefined, supplier: 'Gasthof Zinne' }]);
    await settle();
    expect(shown()).toContain('Gasthof Zinne');
    expect(find('send')).toBeNull();
  });

  it('ein erledigter Beleg wird abgehakt und nicht gebucht', async () => {
    const { http, settle } = await render();
    get('answer-finished').click();
    const request = http.expectOne('/api/questions/1');
    expect(request.request.body).toEqual({ answer: 'leave', finished: true });
    request.flush({});
    await settle();
    expect(shown()).not.toContain('Steuerbüro Federkiel');
  });

  it('nach einer Absage bleibt die Frage stehen', async () => {
    const { http, settle } = await render();
    get('answer-leave').click();
    const request = http.expectOne('/api/questions/1');
    expect(request.request.body).toEqual({ answer: 'leave' });
    request.flush(
      { code: 'busy', message: 'Es läuft schon etwas.' },
      { status: 409, statusText: '' },
    );
    await settle();
    expect(shown()).toContain('Steuerbüro Federkiel');
    expect(disabled('answer-leave')).toBe(false);
  });

  it('„Später“ stellt die Frage hinten an; ohne Vorschlag gibt es kein Buchen', async () => {
    const { settle } = await render();
    expect(get('question-count').textContent?.trim()).toBe('Noch 2 Fragen');
    get('answer-later').click();
    await settle();
    expect(get('question-count').textContent?.trim()).toBe('Noch 2 Fragen, 1 davon für später');
    expect(shown()).toContain('Unbekannt');
    expect(find('answer-book')).toBeNull();
    expect(find('no-proposal')).not.toBeNull();
    get('answer-later').click();
    await settle();
    expect(shown()).toContain('Steuerbüro Federkiel');
  });

  it('weiß der Nutzer es besser, geht sein Satz mit dem Beleg ins Gespräch', async () => {
    const { http, books, settle } = await render('work', QUESTIONS.slice(0, 1));
    expect(find('explain')).toBeNull();
    books.assistant.reload();
    await settle();
    http.expectOne('/api/assistant').flush({ state: 'on', model: 'M', company: 'Mistral' });
    await settle();
    get('explain').click();
    await settle();
    type('sentence-text', 'Das ist der Jahresabschluss');
    get('sentence-send').click();
    const request = http.expectOne({ method: 'POST', url: '/api/chat' });
    expect(request.request.body.text).toMatch(
      /^Zur Rückfrage beim Beleg von Steuerbüro Federkiel, über 2\.380,00\s€: Das ist der/,
    );
  });

  it('bei Betrugsverdacht ist Buchen nicht der naheliegende Knopf', async () => {
    await render(
      'work',
      QUESTIONS.slice(0, 1).map((q): QuestionRow => ({ ...q, fraud: true })),
    );
    expect(get('answer-book').textContent).toContain('Ich habe nachgefragt');
    expect(get('answer-book').classList).not.toContain('mat-mdc-unelevated-button');
  });

  it('ist der Beleg wohl doppelt, liegt „Nicht buchen“ näher', async () => {
    await render(
      'work',
      QUESTIONS.slice(0, 1).map((q): QuestionRow => ({ ...q, twin: true })),
    );
    expect(get('answer-book').textContent).toContain('Zweiter Kauf');
    expect(get('answer-book').classList).not.toContain('mat-mdc-unelevated-button');
    expect(get('answer-finished').classList).toContain('mat-mdc-unelevated-button');
  });

  it('nur ansehen: Buchen gesperrt, selbst machen geht', async () => {
    await render('read');
    expect(disabled('answer-book')).toBe(true);
    expect(disabled('answer-leave')).toBe(false);
    expect(get('blocked-reason').textContent).toContain('nur ansieht');
  });

  it('läuft etwas, sind beide Antworten gesperrt', async () => {
    const { events, settle } = await render();
    events.activity({ running: RUNNING });
    await settle();
    expect(disabled('answer-book')).toBe(true);
    expect(disabled('answer-leave')).toBe(true);
  });

  it('scheitert das Buchen, bleibt derselbe Beleg vorn, und Anlass und Teilnehmer stehen noch da', async () => {
    const [meal, other] = QUESTIONS.map((q): QuestionRow => ({
      ...q,
      proposal: [{ category: 'Bewirtungskosten', grossCents: 5000, taxPercent: 19 }],
      needsMeal: true,
    })) as [QuestionRow, QuestionRow];
    const { http, books, settle } = await render('work', [meal, other]);
    type('meal-occasion', 'Folgeauftrag');
    type('meal-guests', 'Morgenstern, Ritterberg');
    await settle();
    get('answer-book').click();
    await settle();
    // Der Server stellt die Frage unter neuer Nummer ans Ende.
    http
      .expectOne('/api/questions/1')
      .flush({ error: 'Lexware hat abgelehnt.' }, { status: 409, statusText: 'Conflict' });
    books.reload(['questions']);
    http.match('/api/questions').forEach((r) => {
      if (!r.cancelled) r.flush([other, { ...meal, id: 3 }]);
    });
    await settle();
    expect(shown()).toContain('Steuerbüro Federkiel');
    expect(get<HTMLInputElement>('meal-occasion').value).toBe('Folgeauftrag');
    get('answer-later').click();
    await settle();
    expect(shown()).toContain('Unbekannt');
    expect(get<HTMLInputElement>('meal-occasion').value).toBe('');
  });

  it('ein Link zu einem Beleg stellt dessen Frage nach vorn', async () => {
    TestBed.overrideProvider(ActivatedRoute, {
      useValue: { snapshot: { queryParamMap: convertToParamMap({ beleg: 'b2' }) } },
    });
    await render();
    expect(shown()).toContain('Unbekannt');
  });
});
