import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { TransactionRow } from '@protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { connect, find, get, settle } from '../../testing';
import { TransactionsPage } from './transactions';

const row = (id: string, more: Partial<TransactionRow>): TransactionRow => ({
  id,
  account: 'Burgbank',
  date: '2026-03-10',
  name: id,
  purpose: '',
  cents: -990,
  state: 'open',
  ...more,
});

describe('Umsätze', () => {
  afterEach(() => document.body.replaceChildren());

  it('zeigt auf Wunsch nur die Zahlungen, zu denen ein Beleg fehlt', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const { http, events } = connect('work');
    events.send({ type: 'changed', what: ['transactions'] });
    http
      .expectOne('/api/transactions')
      .flush([
        row('Ladenmiete', { missing: true }),
        row('Turmfunk', { match: { sure: true, message: 'Passt.' } }),
        row('Altes', { state: 'assigned' }),
      ]);
    const fixture = TestBed.createComponent(TransactionsPage);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    const list = () => get('transactions').textContent;
    expect(list()).toContain('Turmfunk');
    expect(list()).not.toContain('Altes');

    get('view-missing').click();
    await settle(fixture);
    expect(list()).toContain('Ladenmiete');
    expect(list()).not.toContain('Turmfunk');
    expect(get('missing-hint').textContent).toContain('fehlt in Lexware der Beleg');
  });

  it('bucht Privates auf Knopfdruck und nur einmal zugleich', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const { http, events } = connect('work');
    events.send({ type: 'changed', what: ['transactions'] });
    const kino = row('Kino', { match: { sure: false, message: 'Privat?' }, confirm: 'private' });
    http.expectOne('/api/transactions').flush([kino, row('Ladenmiete', { missing: true })]);
    const fixture = TestBed.createComponent(TransactionsPage);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    const button = get<HTMLButtonElement>('transaction-confirm');
    expect(button.textContent).toContain('Als privat buchen');
    button.click();
    await settle(fixture);
    expect(button.disabled).toBe(true);
    http.expectOne({ method: 'POST', url: '/api/transactions/Kino' }).flush(null);
    await settle(fixture);
    http.expectOne('/api/transactions').flush([{ ...kino, state: 'assigned', confirm: undefined }]);
    await settle(fixture);
    expect(get('transactions').textContent).not.toContain('Kino');
  });

  it('eine Abbuchung, zu der nichts passt, lässt sich für privat erklären', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const { http, events } = connect('work');
    events.send({ type: 'changed', what: ['transactions'] });
    http.expectOne('/api/transactions').flush([
      row('Supermarkt', {
        missing: true,
        mayBePrivate: true,
        match: { sure: false, message: 'Kein Beleg.' },
      }),
      row('Eingang', { cents: 990 }),
    ]);
    const fixture = TestBed.createComponent(TransactionsPage);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    expect(document.querySelectorAll('[data-testid="transaction-private"]').length).toBe(1);
    get('transaction-private').click();
    await settle(fixture);
    const call = http.expectOne({ method: 'POST', url: '/api/transactions/Supermarkt' });
    expect(call.request.body).toEqual({ shown: 'Kein Beleg.', asPrivate: true });
    call.flush(null);
    await settle(fixture);
    const toast = () => document.querySelector('mat-snack-bar-container');
    await vi.waitFor(() => expect(toast()?.textContent).toContain('ist als privat gebucht'));
    toast()?.querySelector('button')?.click();
    await vi.waitFor(() =>
      expect(http.expectOne('/api/chat').request.body).toEqual({
        press: 'release',
        transaction: 'Supermarkt',
      }),
    );
  });

  it('eine falsch zugeordnete Zahlung löst er im Gespräch, offene haben den Knopf nicht', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const { http, events } = connect('work');
    events.send({ type: 'changed', what: ['transactions'] });
    http
      .expectOne('/api/transactions')
      .flush([row('Tankstelle', { state: 'assigned' }), row('Kino', {})]);
    const fixture = TestBed.createComponent(TransactionsPage);
    document.body.append(fixture.nativeElement);
    fixture.componentInstance.view.set('all');
    await settle(fixture);
    expect(document.querySelectorAll('[data-testid="transaction-release"]').length).toBe(1);
    get('transaction-release').click();
    await settle(fixture);
    const call = http.expectOne({ method: 'POST', url: '/api/chat' });
    expect(call.request.body).toEqual({ press: 'release', transaction: 'Tankstelle' });
    call.flush(null);
  });

  it('selbst eingezahltes Bargeld hat einen Knopf für die Umbuchung aus der Kasse', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const { http, events } = connect('work');
    events.send({ type: 'changed', what: ['transactions'] });
    http
      .expectOne('/api/transactions')
      .flush([row('Bareinzahlung', { cents: 95000, fromCash: true }), row('Kino', {})]);
    const fixture = TestBed.createComponent(TransactionsPage);
    document.body.append(fixture.nativeElement);
    fixture.componentInstance.view.set('all');
    await settle(fixture);
    expect(document.querySelectorAll('[data-testid="transaction-from-cash"]').length).toBe(1);
    get('transaction-from-cash').click();
    await settle(fixture);
    const call = http.expectOne({ method: 'POST', url: '/api/chat' });
    expect(call.request.body).toEqual({ press: 'fromCash', transaction: 'Bareinzahlung' });
    call.flush(null);
  });

  it('nur ansehen: der Knopf zum Buchen ist gesperrt und sagt, warum', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const { http, events } = connect('read');
    events.send({ type: 'changed', what: ['transactions'] });
    http.expectOne('/api/transactions').flush([row('Kino', { confirm: 'private' })]);
    const fixture = TestBed.createComponent(TransactionsPage);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    const button = get<HTMLButtonElement>('transaction-confirm');
    expect(button.disabled).toBe(true);
    expect(button.title).toContain('nur ansieht');
  });

  it('bietet nach abgelaufener Anmeldung das Anmelden an', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const { http, events, books } = connect('work');
    const fixture = TestBed.createComponent(TransactionsPage);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    expect(find('job-signIn')).toBeNull();
    const overview = books.overview.value();
    events.send({ type: 'changed', what: ['overview'] });
    http.expectOne('/api/overview').flush({ ...overview, signedIn: false });
    await settle(fixture);
    expect(find('job-signIn')).not.toBeNull();
    expect(document.body.textContent).toContain('abgelaufen');
  });
});
