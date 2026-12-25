import { TestBed } from '@angular/core/testing';
import type { LogRow } from '@protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { connect, get, settle } from '../../testing';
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
        row(3, { outcome: 'unclear' }),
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
});
