import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Reports } from '@protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connect, find, get, settle } from '../../testing';
import { ReportsPage } from './reports';

const base: Reports = {
  invoices: [
    { id: 'r1', customer: 'Zugbrücke', openCents: 10000, grossCents: 11900, daysOverdue: 10 },
    { id: 'r2', customer: 'Mühle', openCents: 5000, grossCents: 5000, daysOverdue: 0 },
  ],
  months: ['2026-11', '2026-10'],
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
      expenses: { count: 0, grossCents: 0, taxCents: 0 },
      vatCents: 1900,
      profitCents: 10000,
      ignored: { unchecked: 2, draft: 0, voided: 0 },
      todos: [
        {
          kind: 'unchecked' as const,
          message: '6 Belege sind noch nicht gebucht.',
          items: ['A', 'B', 'C', 'D', 'E', 'F'],
        },
      ],
    };
    answer({ ...base, month });
    await settle(fixture);
    const todo = get('todo-unchecked');
    expect(todo.textContent).toContain('A; B; C; D und 2 weitere');
    expect(todo.querySelector('a')?.getAttribute('href')).toBe('/belege');
    expect(find('reserve')).toBeNull();

    const percent = get<HTMLInputElement>('percent');
    percent.value = '30';
    percent.dispatchEvent(new Event('input'));
    get('percent-save').click();
    const saved = await vi.waitFor(() => http.expectOne({ method: 'POST', url: '/api/reports' }));
    expect(saved.request.body).toEqual({ incomeTaxPercent: 30 });
    answer({ ...base, month: { ...month, incomeTaxPercent: 30, reserveCents: 4900 } });
    await settle(fixture);
    expect(get('reserve').textContent).toMatch(/49,00/);
    answer({ ...base, month: { ...month, todos: [] } });
    await settle(fixture);
    expect(get('month-todos').textContent).toContain('nichts Offenes mehr');
  });

  it('entwirft eine Zahlungserinnerung und sagt danach, dass sie in Lexware liegt', async () => {
    const { http, events } = connect('test');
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
    expect(get('invoices').textContent).toContain('liegt als Entwurf in Lexware');
  });
});
