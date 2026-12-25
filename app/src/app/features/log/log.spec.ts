import { TestBed } from '@angular/core/testing';
import type { LogRow } from '@protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UiConfirm } from '../../ui/confirm/ui-confirm';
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

  it('zu Geklärtem gibt es nichts zu sagen, und allein Zugeordnetes heißt auch so', async () => {
    const { http, events } = connect('work');
    events.send({ type: 'changed', what: ['log'] });
    http.expectOne('/api/log').flush([row(1, { by: 'match' })]);
    const fixture = TestBed.createComponent(LogPage);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    expect(find('log-arrived')).toBeNull();
    expect(get('log').textContent).toContain('von allein, weil alles eindeutig passte');
  });
});
