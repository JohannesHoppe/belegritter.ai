import { TestBed } from '@angular/core/testing';
import type { LogRow } from '@protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UiConfirm } from '../../ui/confirm/ui-confirm';
import { UiSheet } from '../../ui/sheet/ui-sheet';
import type { SentenceTopic } from '../shared/sentence-sheet';
import { connect, find, get, mount, settle } from '../../testing';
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
    const { serve } = connect('work');
    serve('log', [
      row(1, { rules: ['Turmfunk ist Telekommunikation'] }),
      row(2, { outcome: 'failed', by: 'user', detail: 'Lexware hat abgelehnt.' }),
      row(3, { outcome: 'unclear', ask: true }),
    ]);
    await mount(LogPage);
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
      const { http, serve } = connect('read');
      serve('log', [row(3, { outcome: 'unclear', ask: true })]);
      const fixture = await mount(LogPage);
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
    const { serve } = connect('work');
    serve('log', [row(2, { current: true, change: 'Porto 12,49 €' }), row(1, {})]);
    await mount(LogPage);
    expect(document.querySelectorAll('[data-testid="log-rebook"]').length).toBe(1);
    expect(get('log').textContent).toContain('Porto 12,49\u00a0€');
    const open = vi.spyOn(TestBed.inject(UiSheet), 'open').mockReturnValue(undefined as never);
    get('log-rebook').click();
    const topic = open.mock.calls[0]?.[1] as SentenceTopic;
    expect(topic.ask('Das war Porto.')).toBe(
      'Der Beleg Beleg 2 ist falsch gebucht. Buch ihn um: Das war Porto.',
    );
  });

  it('eine falsch zugeordnete Zahlung lässt sich vom Logbuch aus lösen', async () => {
    const { http, serve } = connect('work');
    serve('log', [row(2, { payment: 'u1' }), row(1, {})]);
    await mount(LogPage);
    expect(document.querySelectorAll('[data-testid="log-release"]').length).toBe(1);
    get('log-release').click();
    expect(http.expectOne('/api/chat').request.body).toEqual({
      press: 'release',
      transaction: 'u1',
    });
  });

  it('ein Kasseneintrag lässt sich vom Logbuch aus stornieren', async () => {
    const { http, serve } = connect('work');
    serve('log', [row(2, { cash: true }), row(1, {})]);
    await mount(LogPage);
    expect(document.querySelectorAll('[data-testid="log-cash"]').length).toBe(1);
    get('log-cash').click();
    expect(http.expectOne('/api/chat').request.body).toEqual({ press: 'cancelCash', entry: 2 });
  });

  it('zu Geklärtem gibt es nichts zu sagen, und allein Zugeordnetes heißt auch so', async () => {
    const { serve } = connect('work');
    serve('log', [row(1, { by: 'match' })]);
    await mount(LogPage);
    expect(find('log-arrived')).toBeNull();
    expect(get('log').textContent).toContain('weil alles eindeutig passte');
  });
});
