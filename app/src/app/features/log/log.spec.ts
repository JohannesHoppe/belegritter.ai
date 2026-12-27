import { TestBed } from '@angular/core/testing';
import type { LogRow } from '@protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UiConfirm } from '../../ui/confirm/ui-confirm';
import { UiSheet } from '../../ui/sheet/ui-sheet';
import type { SentenceTopic } from '../shared/sentence-sheet';
import { connect, find, get, settle } from '../../testing';
import { LogPage } from './log';

const row = (id: number, more: Partial<LogRow>): LogRow => ({
  id,
  at: '2026-12-24T18:00:00Z',
  subject: `Beleg ${id}`,
  change: 'gebucht',
  reason: '',
  outcome: 'done',
  by: 'rule',
  ...more,
});

describe('Logbuch', () => {
  afterEach(() => document.body.replaceChildren());

  it('nennt zu jedem Eintrag das wahre Ergebnis und wer es wollte', async () => {
    const { http, events } = connect('work');
    events.send({ type: 'changed', what: ['log'] });
    http
      .expectOne('/api/log')
      .flush([
        row(1, { rules: ['Turmfunk ist Telekommunikation'] }),
        row(2, { outcome: 'failed', by: 'user', detail: 'Lexware hat abgelehnt.' }),
        row(3, { outcome: 'unclear', ask: true }),
      ]);
    const fixture = TestBed.createComponent(LogPage);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    expect([...get('log').querySelectorAll('.chip')].map((c) => c.textContent)).toEqual([
      'Erledigt',
      'Nicht geklappt',
      'Unklar',
    ]);
    const text = get('log').textContent;
    expect(text).toContain('Regel: „Turmfunk ist Telekommunikation“');
    expect(text).toContain('nach deiner Regel');
    expect(text).toContain('von dir bestätigt');
    expect(text).toContain('Lexware hat abgelehnt.');
  });

  it.each([
    ['log-arrived', true],
    ['log-missing', false],
  ])(
    'eine unklare Änderung klärt der Nutzer selbst, nach einer Rückfrage: %s',
    async (button, happened) => {
      const { http, events } = connect('read');
      events.send({ type: 'changed', what: ['log'] });
      http.expectOne('/api/log').flush([row(3, { outcome: 'unclear', ask: true })]);
      const fixture = TestBed.createComponent(LogPage);
      document.body.append(fixture.nativeElement);
      await settle(fixture);
      const confirm = vi.spyOn(TestBed.inject(UiConfirm), 'confirm').mockResolvedValue(false);
      get(button).click();
      await settle(fixture);
      http.expectNone('/api/log/3');
      confirm.mockResolvedValue(true);
      get(button).click();
      await settle(fixture);
      const { request } = http.expectOne('/api/log/3');
      expect(request.body).toEqual({ happened });
    },
  );

  it('eine geltende Buchung lässt sich mit einem Satz umbuchen, eine überholte nicht', async () => {
    const { http, events } = connect('work');
    events.send({ type: 'changed', what: ['log'] });
    http
      .expectOne('/api/log')
      .flush([row(2, { current: true, change: 'Porto 12,49 €' }), row(1, {})]);
    const fixture = TestBed.createComponent(LogPage);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    expect(document.querySelectorAll('[data-testid="log-rebook"]').length).toBe(1);
    expect(get('log').textContent).toContain('Porto 12,49\u00a0€');
    const open = vi.spyOn(TestBed.inject(UiSheet), 'open').mockReturnValue(undefined as never);
    get('log-rebook').click();
    const topic = open.mock.calls[0]?.[1] as SentenceTopic;
    expect(topic.ask('Das war Porto.')).toBe(
      'Der Beleg Beleg 2 ist falsch gebucht. Buch ihn um: Das war Porto.',
    );
  });

  it('ein Kasseneintrag lässt sich vom Logbuch aus stornieren', async () => {
    const { http, events } = connect('work');
    events.send({ type: 'changed', what: ['log'] });
    http.expectOne('/api/log').flush([row(2, { cash: true }), row(1, {})]);
    const fixture = TestBed.createComponent(LogPage);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    expect(document.querySelectorAll('[data-testid="log-cash"]').length).toBe(1);
    get('log-cash').click();
    expect(http.expectOne('/api/chat').request.body).toEqual({ press: 'cancelCash', entry: 2 });
  });

  it('zu Geklärtem gibt es nichts zu sagen, und allein Zugeordnetes heißt auch so', async () => {
    const { http, events } = connect('work');
    events.send({ type: 'changed', what: ['log'] });
    http.expectOne('/api/log').flush([row(1, { by: 'match' })]);
    const fixture = TestBed.createComponent(LogPage);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    expect(find('log-arrived')).toBeNull();
    expect(get('log').textContent).toContain('weil alles eindeutig passte');
  });
});
