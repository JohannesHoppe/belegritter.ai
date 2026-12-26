import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { MissingRow } from '@protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { connect, find, get, overviewOf, settle } from '../../testing';
import { OverviewPage } from './overview';

describe('Übersicht', () => {
  afterEach(() => document.body.replaceChildren());

  it('meldet eine fehlende Zahlung, bis sie da ist', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const { http, events } = connect('read');
    const answer = (missing: MissingRow[]) => {
      events.send({ type: 'changed', what: ['overview'] });
      http.expectOne('/api/overview').flush({ ...overviewOf('read'), missing });
    };
    answer([{ id: 3, overdue: true, message: 'Keine Zahlung an Finanzamt gefunden.' }]);
    const fixture = TestBed.createComponent(OverviewPage);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    expect(get('missing').textContent).toContain('Keine Zahlung an Finanzamt gefunden.');
    answer([]);
    await settle(fixture);
    expect(find('missing')).toBeNull();
  });

  it('meldet, was vielleicht doppelt bezahlt ist', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const { http, events } = connect('read');
    events.send({ type: 'changed', what: ['overview'] });
    http
      .expectOne('/api/overview')
      .flush({ ...overviewOf('read'), paidTwice: ['An Mira Kamm gingen zweimal 100,00 €.'] });
    const fixture = TestBed.createComponent(OverviewPage);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    expect(get('paid-twice').textContent).toContain('An Mira Kamm gingen zweimal');
  });
});
