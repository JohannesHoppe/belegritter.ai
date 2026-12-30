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

  it('meldet nicht alles als gebucht, solange noch ein Beleg beim Nutzer liegt', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const { http, events } = connect('read');
    const base = overviewOf('read');
    const answer = (left: number) => {
      events.send({ type: 'changed', what: ['overview'] });
      http.expectOne('/api/overview').flush({
        ...base,
        transactionsRead: true,
        open: { ...base.open, receipts: 0, questions: 0, transactions: 0, left },
      });
    };
    answer(1);
    const fixture = TestBed.createComponent(OverviewPage);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    expect(document.body.textContent).toContain('1 Beleg liegt noch bei dir.');
    answer(0);
    await settle(fixture);
    expect(document.body.textContent).toContain('Alles gebucht und zugeordnet.');
  });

  it('sagt, was genau noch offen ist', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const { http, events } = connect('read');
    const base = overviewOf('read');
    events.send({ type: 'changed', what: ['overview'] });
    http.expectOne('/api/overview').flush({
      ...base,
      open: { ...base.open, receipts: 0, questions: 1, transactions: 3 },
    });
    const fixture = TestBed.createComponent(OverviewPage);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    expect(get('open-count').textContent).toBe('Noch offen: 1 Rückfrage und 3 Umsätze');
  });

  it('nennt bei einer einzigen Rechnung den Betrag nur einmal', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const { http, events } = connect('read');
    const base = overviewOf('read');
    const answer = (names: string[]) => {
      events.send({ type: 'changed', what: ['overview'] });
      http.expectOne('/api/overview').flush({
        ...base,
        toPay: { ...base.toPay, count: names.length, cents: names.length * 23_800, names },
      });
    };
    answer(['Holz GmbH, R-1: 238,00 €']);
    const fixture = TestBed.createComponent(OverviewPage);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    expect(document.body.textContent).toContain(
      '1 Rechnung ist noch zu bezahlen (Holz GmbH, R-1: 238,00 €)',
    );
    answer(['Holz GmbH, R-1: 238,00 €', 'Farben KG, R-2: 238,00 €']);
    await settle(fixture);
    expect(document.body.textContent).toMatch(
      /2 Rechnungen sind noch zu bezahlen, zusammen 476,00\s€ \(/,
    );
  });

  it('nennt eine fremde Bankverbindung schon in der Übersicht', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const { http, events } = connect('read');
    const base = overviewOf('read');
    events.send({ type: 'changed', what: ['overview'] });
    http
      .expectOne('/api/overview')
      .flush({ ...base, open: { ...base.open, questions: 4, fraud: 1 } });
    const fixture = TestBed.createComponent(OverviewPage);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    expect(document.body.textContent).toContain('Vorsicht, möglicher Betrug bei einem Beleg.');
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
