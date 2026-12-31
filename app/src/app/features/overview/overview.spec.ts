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
    answer([{ id: 3, overdue: true, message: 'Ob die Zahlung schon raus ist, weiß ich nicht.' }]);
    const fixture = TestBed.createComponent(OverviewPage);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    expect(get('missing').textContent).toContain('weiß ich nicht');
    expect(find('late')).toBeNull();
    answer([{ id: 3, overdue: true, late: true, message: 'Steht schon oben.' }]);
    await settle(fixture);
    expect(find('missing')).toBeNull();
    answer([{ id: 3, overdue: false, message: 'Fällig ist sie am 10.1.' }]);
    await settle(fixture);
    expect(get('missing').textContent).toContain('Fällig ist sie am 10.1.');
    expect(find('late')).toBeNull();
    answer([]);
    await settle(fixture);
    expect(find('missing')).toBeNull();
  });

  it('zeigt überfällige Rechnungen und Steuern ganz oben', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const { http, events } = connect('read');
    events.send({ type: 'changed', what: ['overview'] });
    http.expectOne('/api/overview').flush({
      ...overviewOf('read'),
      late: {
        rows: [
          {
            id: 'b1',
            tax: true,
            what: 'Umsatzsteuer',
            text: '412,00 €, fällig war der 10.12.2026',
          },
        ],
        more: { count: 857, cents: 100_000 },
      },
    });
    const fixture = TestBed.createComponent(OverviewPage);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    expect(get('late').textContent).toContain('Umsatzsteuer: 412,00 €, fällig');
    expect(get('late-more').textContent).toMatch(
      /Dazu kommen 857 weitere Rechnungen über zusammen 1\.000,00\s€\./,
    );
    const after = get('late').compareDocumentPosition(get('arena'));
    expect(after & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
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
