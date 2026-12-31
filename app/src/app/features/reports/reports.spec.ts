import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Reports } from '@protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connect, find, get, settle } from '../../testing';
import { UiToast } from '../../ui/toast/ui-toast';
import { Binder } from './binder';
import { ReportsPage } from './reports';

const base: Reports = {
  invoices: [
    { id: 'r1', customer: 'Zugbrücke', openCents: 10000, grossCents: 11900, daysOverdue: 10 },
    { id: 'r2', customer: 'Mühle', openCents: 5000, grossCents: 5000, daysOverdue: 0 },
  ],
  months: ['2026-11', '2026-10'],
  outlook: { read: false, costs: [], monthlyCents: 0, otherCents: 0, dueCents: 0 },
};

describe('Berichte', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([])] }));
  afterEach(() => document.body.replaceChildren());

  it('zeigt offene Rechnungen sofort, den Monat auf Wunsch und die Rücklage nach Eingabe', async () => {
    const { http, events } = connect('read');
    const answer = (reports: Reports) => {
      events.send({ type: 'changed', what: ['reports'] });
      http.expectOne({ method: 'GET', url: '/api/reports' }).flush(reports);
    };
    answer(base);
    const fixture = TestBed.createComponent(ReportsPage);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    expect(get('invoices-total').textContent).toMatch(/150,00.€ aus 2 Rechnungen/);
    expect(get('invoices').textContent).toContain('10 Tage überfällig');

    get('view-month').click();
    await settle(fixture);
    expect(find('month-report')).toBeNull();
    get('job-readMonth').click();
    const job = http.expectOne('/api/jobs');
    expect(job.request.body).toEqual({ job: 'readMonth', month: '2026-11' });
    job.flush(null);

    const totals = { count: 1, grossCents: 11900, taxCents: 1900 };
    const month = {
      month: '2026-11',
      income: totals,
      expenses: { count: 2, grossCents: 3570, taxCents: 570 },
      vatCents: 1330,
      profitCents: 7000,
      ignored: { unchecked: 2, draft: 0, voided: 0 },
      todos: [
        {
          kind: 'unchecked' as const,
          message: '6 Belege sind noch nicht gebucht.',
          items: ['A', 'B', 'C', 'D', 'E', 'F'],
        },
        { kind: 'undated' as const, message: 'Ein Beleg hat kein Datum.', items: ['G'] },
      ],
    };
    answer({ ...base, month });
    await settle(fixture);
    const sums = () =>
      [...get('month-report').querySelectorAll('.sums > div')].map((d) =>
        [...d.children].map((c) => c.textContent.replace(/\s+/g, ' ').trim()).join(' '),
      );
    expect(sums()).toEqual([
      'Einnahmen 1 Beleg, darin 19,00 € Umsatzsteuer 119,00 €',
      'Ausgaben 2 Belege, darin 5,70 € Umsatzsteuer 35,70 €',
      'Einnahmen minus Ausgaben, ohne Umsatzsteuer 70,00 €',
      'Umsatzsteuer ans Finanzamt Geschätzt 13,30 €',
    ]);
    const todo = get('todo-unchecked');
    expect(todo.textContent).toContain('A; B; C; D und 2 weitere');
    const ways = [...get('month-ways').querySelectorAll('a')];
    expect(ways.map((way) => way.getAttribute('href'))).toEqual(['/belege']);
    expect(find('reserve')).toBeNull();

    // Ändern darf Belegritter hier nichts, also startet auch der Export nicht.
    expect(get<HTMLButtonElement>('month-export').disabled).toBe(true);

    const percent = get<HTMLInputElement>('percent');
    percent.value = '150';
    percent.dispatchEvent(new Event('input'));
    get('percent-save').click();
    await settle(fixture);
    http.expectNone({ method: 'POST', url: '/api/reports' });
    expect(document.body.textContent).toContain('Bitte eine ganze Zahl von 0 bis 99.');
    percent.value = '30';
    percent.dispatchEvent(new Event('input'));
    get('percent-save').click();
    const saved = await vi.waitFor(() => http.expectOne({ method: 'POST', url: '/api/reports' }));
    expect(saved.request.body).toEqual({ incomeTaxPercent: 30 });
    answer({ ...base, month: { ...month, incomeTaxPercent: 30, reserveCents: 4900 } });
    await settle(fixture);
    expect(get('reserve').textContent).toMatch(/49,00/);
    const takings = {
      kind: 'takings' as const,
      message: 'Keine Tageseinnahme gebucht.',
      items: [],
    };
    answer({ ...base, month: { ...month, vatCents: -570, todos: [takings] } });
    await settle(fixture);
    expect(get('no-estimate').textContent).toContain('Erst mit deinen Tageseinnahmen');
    expect(get('month-report').textContent).not.toContain('Finanzamt');
    answer({ ...base, month: { ...month, vatCents: -570, todos: [] } });
    await settle(fixture);
    expect(get('month-todos').textContent).toContain('nichts Offenes mehr');
    expect(sums()[3]).toBe('Umsatzsteuer vom Finanzamt zurück Geschätzt 5,70 €');
  });

  it('ein schon hinterlegter Steuersatz steht im Feld, auch wenn der Bericht später kommt', async () => {
    const { http, events } = connect('read');
    const toast = vi.spyOn(TestBed.inject(UiToast), 'error');
    const fixture = TestBed.createComponent(ReportsPage);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    get('view-month').click();
    await settle(fixture);
    const none = { count: 0, grossCents: 0, taxCents: 0 };
    events.send({ type: 'changed', what: ['reports'] });
    http.expectOne({ method: 'GET', url: '/api/reports' }).flush({
      ...base,
      month: {
        month: '2026-11',
        income: none,
        expenses: none,
        vatCents: 0,
        profitCents: 0,
        incomeTaxPercent: 28,
        ignored: { unchecked: 0, draft: 0, voided: 0 },
        todos: [],
      },
    });
    await settle(fixture);
    expect(get<HTMLInputElement>('percent').value).toBe('28');

    get('percent-save').click();
    http
      .expectOne({ method: 'POST', url: '/api/reports' })
      .flush({ code: 'x', message: 'Nicht gespeichert.' }, { status: 500, statusText: '' });
    await settle(fixture);
    expect(toast).toHaveBeenCalledExactlyOnceWith('Nicht gespeichert.');
  });

  it('nur ansehen: Entwerfen und Erinnern sind gesperrt', async () => {
    const { http, events } = connect('read');
    const [late] = base.invoices;
    events.send({ type: 'changed', what: ['reports'] });
    http
      .expectOne({ method: 'GET', url: '/api/reports' })
      .flush({ ...base, invoices: [{ ...late, reminder: 'possible' }] });
    const fixture = TestBed.createComponent(ReportsPage);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    expect(get<HTMLButtonElement>('sales-new').disabled).toBe(true);
    expect(get<HTMLButtonElement>('invoice-remind').disabled).toBe(true);
  });

  it('der Export für den Steuerberater beginnt im Gespräch', async () => {
    const { http, events } = connect('work');
    const none = { count: 0, grossCents: 0, taxCents: 0 };
    const month = {
      month: '2026-11',
      income: none,
      expenses: none,
      vatCents: 0,
      profitCents: 0,
      ignored: { unchecked: 0, draft: 0, voided: 0 },
      todos: [],
    };
    events.send({ type: 'changed', what: ['reports'] });
    http.expectOne({ method: 'GET', url: '/api/reports' }).flush({ ...base, month });
    const fixture = TestBed.createComponent(ReportsPage);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    get('view-month').click();
    await settle(fixture);
    get('month-export').click();
    get('month-export').click();
    const said = http.expectOne({ method: 'POST', url: '/api/chat' });
    expect(said.request.body).toEqual({ press: 'exportMonth', month: '2026-11' });
  });

  it('legt eine Belegmappe an und nennt, was darin fehlt', async () => {
    const { http, events } = connect('read');
    const answer = (reports: Reports) => {
      events.send({ type: 'changed', what: ['reports'] });
      http.expectOne({ method: 'GET', url: '/api/reports' }).flush(reports);
    };
    answer({ ...base, months: ['2026-11', '2026-02', '2025-12'] });
    const fixture = TestBed.createComponent(ReportsPage);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    get('view-binder').click();
    await settle(fixture);
    const category = get<HTMLInputElement>('binder-category');
    category.value = 'a ';
    category.dispatchEvent(new Event('input'));
    get('job-collectBinder').click();
    http.expectNone('/api/jobs');
    category.value = ' Bewirtung ';
    category.dispatchEvent(new Event('input'));
    get('job-collectBinder').click();
    const job = http.expectOne('/api/jobs');
    expect(job.request.body).toEqual({
      job: 'collectBinder',
      binder: { from: '2026-02', to: '2026-11', kind: 'expenses', category: 'Bewirtung' },
    });
    job.flush(null);
    const binder = {
      folder: '/Belege/mappen/M',
      count: 2,
      expenseCents: 11900,
      incomeCents: 5000,
      unchecked: 1,
    };
    answer({ ...base, binder: { ...binder, withoutFile: ['Gasthof, N1'] } });
    await settle(fixture);
    expect(get('binder').textContent).toContain('/Belege/mappen/M');
    expect(get('binder').textContent).toMatch(/Einnahmen: 50,00.€\.\s+Ausgaben: 119,00.€/);
    expect(get('binder-without-file').textContent).toContain('Gasthof, N1');
    expect(get('binder-unchecked').textContent).toContain('1 Beleg aus dieser Zeit ist noch nicht');
  });

  it('entwirft eine Zahlungserinnerung und sagt danach, dass sie in Lexware liegt', async () => {
    const { http, events } = connect('work');
    const answer = (reminder: 'possible' | 'done') => {
      const [late, ...rest] = base.invoices;
      const invoices = late ? [{ ...late, reminder }, ...rest] : [];
      http.expectOne({ method: 'GET', url: '/api/reports' }).flush({ ...base, invoices });
    };
    events.send({ type: 'changed', what: ['reports'] });
    answer('possible');
    const fixture = TestBed.createComponent(ReportsPage);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    get('invoice-remind').click();
    http.expectOne({ method: 'POST', url: '/api/reminders/r1' }).flush(null);
    await settle(fixture);
    answer('done');
    await settle(fixture);
    expect(find('invoice-remind')).toBeNull();
    expect(get('invoices').textContent).toContain('schon ein Schreiben angelegt');
  });

  it('eine halbe Kategorie hält die Mappe mit Einnahmen nicht auf, denn dort gibt es keine', async () => {
    const { http, events } = connect('read');
    events.send({ type: 'changed', what: ['reports'] });
    http.expectOne({ method: 'GET', url: '/api/reports' }).flush(base);
    const fixture = TestBed.createComponent(Binder);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    const { form, kind } = fixture.componentInstance;
    form.controls.category.setValue('a');
    get('job-collectBinder').click();
    http.expectNone('/api/jobs');
    kind.set('income');
    await settle(fixture);
    get('job-collectBinder').click();
    const { binder } = http.expectOne('/api/jobs').request.body;
    expect(binder).toEqual({ from: '2026-10', to: '2026-11', kind: 'income' });
  });
});
