import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RuleRow, Stage, SuggestionRow } from '@protocol';
import { connect, find, get, settle } from '../../testing';
import { RulesPage } from './rules';

const RULE: RuleRow = {
  id: 1,
  text: 'Turmfunk ist Telekommunikation',
  meaning: 'Belege von „Turmfunk“ …',
  autonomous: false,
};
const SUGGESTION: SuggestionRow = {
  id: 50,
  source: 'books',
  text: 'Rechnungen von Turmhost sind immer Webhosting.',
  meaning: '',
  why: '4 Belege sind so gebucht.',
  deviating: ['Turmhost, Nr. 7, 9,00 €, Porto'],
};

async function open(stage: Stage = 'work') {
  const { http, events } = connect(stage);
  events.send({ type: 'changed', what: ['rules', 'suggestions', 'notes'] });
  http.expectOne('/api/rules').flush([RULE]);
  http.expectOne('/api/suggestions').flush([SUGGESTION]);
  const fixture = TestBed.createComponent(RulesPage);
  document.body.append(fixture.nativeElement);
  await settle(fixture);
  return { http, fixture };
}

const toggle = () => get('rule-trust').querySelector<HTMLButtonElement>('button[role="switch"]');

describe('Regeln', () => {
  afterEach(() => document.body.replaceChildren());

  it('der Schalter erlaubt das Buchen ohne Rückfrage und springt bei einem Fehler zurück', async () => {
    const { http, fixture } = await open();
    toggle()?.click();
    const request = http.expectOne('/api/rules/1');
    expect(request.request.body).toEqual({ autonomous: true });
    request.flush({ code: 'x', message: 'Nein.' }, { status: 409, statusText: '' });
    await settle(fixture);
    expect(toggle()?.getAttribute('aria-checked')).toBe('false');
  });

  it('nach dem Löschen bietet Belegritter an, die Buchungen abzugleichen', async () => {
    const { http, fixture } = await open();
    get('rule-change').click();
    await settle(fixture);
    get('sentence-remove').click();
    (await vi.waitFor(() => get('confirm-ok'))).click();
    const request = await vi.waitFor(() =>
      http.expectOne({ method: 'DELETE', url: '/api/rules/1' }),
    );
    request.flush(null);
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain('Gebuchte Belege abgleichen?'),
    );
    get('confirm-ok').click();
    const job = await vi.waitFor(() => http.expectOne('/api/jobs'));
    expect(job.request.body).toEqual({ job: 'reviewBookings' });
  });

  it('nach einem Nein bleiben Regel und Notiz', async () => {
    const { http, fixture } = await open();
    http
      .match('/api/notes')
      .forEach((r) => r.flush([{ id: 4, at: '2026-12-24T18:00:00Z', text: 'Zahlt bar' }]));
    get('rule-change').click();
    await settle(fixture);
    get('sentence-remove').click();
    (await vi.waitFor(() => get('confirm-cancel'))).click();
    await vi.waitFor(() => expect(find('confirm-cancel')).toBeNull());
    await settle(fixture);
    http.expectNone('/api/rules/1');

    get('view-notes').click();
    await settle(fixture);
    get('note-delete').click();
    (await vi.waitFor(() => get('confirm-cancel'))).click();
    await vi.waitFor(() => expect(find('confirm-cancel')).toBeNull());
    await settle(fixture);
    http.expectNone('/api/notes/4');
  });

  it('ein Eintrag verschwindet erst nach einem Ja vom Merkzettel', async () => {
    const { http, fixture } = await open();
    http
      .match('/api/notes')
      .forEach((r) =>
        r.flush([{ id: 4, at: '2026-12-24T18:00:00Z', text: 'Burg Zinne zahlt bar' }]),
      );
    get('view-notes').click();
    await settle(fixture);
    expect(get('notes').textContent).toContain('Burg Zinne zahlt bar');
    get('note-delete').click();
    (await vi.waitFor(() => get('confirm-ok'))).click();
    await vi.waitFor(() => http.expectOne({ method: 'DELETE', url: '/api/notes/4' }));
  });

  it('ein Vorschlag nennt seinen Grund und die Abweichungen und lässt sich übernehmen', async () => {
    const { http, fixture } = await open('read');
    get('view-suggestions').click();
    await settle(fixture);
    expect(get('suggestions').textContent).toContain('Anders gebucht: Turmhost, Nr. 7');
    get('suggestion-accept').click();
    get('suggestion-accept').click();
    expect(http.expectOne('/api/suggestions/50').request.body).toEqual({ accept: true });
    expect(find('rules')).toBeNull();
  });
});
