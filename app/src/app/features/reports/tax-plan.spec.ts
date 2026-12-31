import { TestBed } from '@angular/core/testing';
import type { TaxInfo } from '@protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { connect, find, get, settle } from '../../testing';
import { TaxPlan } from './tax-plan';

const info: TaxInfo = {
  year: '2026',
  days: {
    '2026': {
      income: ['2026-03-10', '2026-06-10', '2026-09-10', '2026-12-10'],
      trade: ['2026-02-16', '2026-05-15', '2026-08-17', '2026-11-16'],
    },
    '2027': {
      income: ['2027-03-10', '2027-06-10', '2027-09-10', '2027-12-10'],
      trade: ['2027-02-15', '2027-05-18', '2027-08-16', '2027-11-15'],
    },
  },
  rates: [
    { tax: 'income', day: '2026-03-10', cents: 125_050, state: 'paid' },
    { tax: 'income', day: '2026-06-20', cents: 125_050, state: 'late' },
  ],
  papers: [],
  guess: 'advisor',
  company: false,
  trade: true,
  vat: true,
};

async function open(answer = info) {
  const { http } = connect('work');
  const fixture = TestBed.createComponent(TaxPlan);
  document.body.append(fixture.nativeElement);
  http.expectOne({ method: 'GET', url: '/api/taxes' }).flush(answer);
  await settle(fixture);
  const type = (id: string, value: string) => {
    const field = get<HTMLInputElement>(id);
    field.value = value;
    field.dispatchEvent(new Event('input'));
  };
  const value = (id: string) => get<HTMLInputElement>(id).value;
  return { http, fixture, type, value };
}

describe('Steuertermine', () => {
  afterEach(() => document.body.replaceChildren());

  it('zeigt vier Termine je Steuer, was bezahlt ist und einen verlegten Termin an seiner Stelle', async () => {
    const { value } = await open();
    expect(value('tax-amount-income-0')).toBe('1.250,50');
    expect(value('tax-day-income-1')).toBe('2026-06-20');
    expect(value('tax-amount-income-2')).toBe('');
    expect(get('tax-income').textContent).toContain('Überfällig');
    expect(find('tax-paid-income-0')).toBeNull();
    expect(value('tax-day-trade-3')).toBe('2026-11-16');
    expect(get<HTMLInputElement>('filer-advisor').checked).toBe(true);
  });

  it('übernimmt einen Betrag für alle vier und schickt nur ausgefüllte Raten', async () => {
    const { http, fixture, type } = await open({ ...info, rates: [] });
    type('tax-amount-trade-0', '1.300');
    await settle(fixture);
    get('tax-repeat-trade').click();
    type('tax-amount-trade-3', '1300,5 €');
    get('tax-save').click();
    const request = http.expectOne({ method: 'POST', url: '/api/taxes' });
    expect(request.request.body).toEqual({
      year: '2026',
      filer: 'advisor',
      rates: ['2026-02-16', '2026-05-15', '2026-08-17', '2026-11-16'].map((day, i) => ({
        tax: 'trade',
        day,
        cents: i === 3 ? 130_050 : 130_000,
      })),
    });
    request.flush(info);
    await settle(fixture);
  });

  it('merkt sich, was der Nutzer schon bezahlt hat', async () => {
    const { http, fixture } = await open();
    get('tax-paid-income-1').click();
    const request = http.expectOne({ method: 'POST', url: '/api/taxes' });
    expect(request.request.body.rates[1]).toEqual({
      tax: 'income',
      day: '2026-06-20',
      cents: 125_050,
      paid: true,
    });
    request.flush({
      ...info,
      rates: info.rates.map((r) => ({ ...r, state: 'paid' as const, paid: true as const })),
    });
    await settle(fixture);
    expect(find('tax-late-income-1')).toBeNull();
    expect(get('tax-income').textContent).not.toContain('Geschäftskonto');
    get('tax-unpaid-income-1').click();
    const back = http.expectOne({ method: 'POST', url: '/api/taxes' });
    expect(back.request.body.rates[1].paid).toBeUndefined();
    back.flush(info);
    await settle(fixture);
  });

  it('rät bei privat bezahlter Gewerbesteuer zum Erfassen und zum Geschäftskonto', async () => {
    await open({
      ...info,
      rates: [{ tax: 'trade', day: '2026-02-16', cents: 50_000, paid: true, state: 'paid' }],
    });
    expect(get('tax-trade').textContent).toContain('Geschäftskonto');
  });

  it('trägt ein, was im Bescheid steht, lässt Unsicheres leer und speichert erst auf Klick', async () => {
    const { http, fixture, value } = await open({ ...info, rates: [] });
    URL.createObjectURL = vi.fn(() => 'blob:bescheid');
    URL.revokeObjectURL = vi.fn();
    const picker = get<HTMLInputElement>('tax-notice-file');
    Object.defineProperty(picker, 'files', {
      value: [new File(['x'], 'bescheid.png', { type: 'image/png' })],
    });
    picker.dispatchEvent(new Event('change'));
    http.expectOne({ method: 'POST', url: '/api/taxes/draft' }).flush({
      rates: [
        { tax: 'trade', day: '2027-02-15', cents: 130_000 },
        { tax: 'trade', day: '2027-05-18', cents: 130_000 },
      ],
      unsure: [{ tax: 'trade', day: '2027-08-16' }],
    });
    await settle(fixture);
    expect(value('tax-day-trade-0')).toBe('2027-02-15');
    expect(value('tax-amount-trade-1')).toBe('1.300,00');
    expect(value('tax-amount-trade-2')).toBe('');
    expect(get('tax-notice-result').textContent).toContain('2 Beträge sind eingetragen');
    expect(get('tax-notice-result').textContent).toContain('16.08.2027');
    expect(document.querySelector('.sheet img')).not.toBeNull();
    http.expectNone({ method: 'POST', url: '/api/taxes' });
    get('tax-save').click();
    const saved = http.expectOne({ method: 'POST', url: '/api/taxes' });
    expect(saved.request.body.notice).toEqual(['trade']);
    saved.flush({ ...info, year: '2027', rates: [], papers: [{ tax: 'trade', year: '2027' }] });
    await settle(fixture);
    expect(get('tax-kept-trade').textContent).toContain('Bescheid für 2027 liegt bereit');
    expect(find('tax-kept-income')).toBeNull();
    expect(document.querySelector('.sheet')).toBeNull();
    expect(get('tax-notice-result').textContent).toBe('');
  });

  it('sagt, wenn im Bescheid keine Vorauszahlungen stehen, und ändert nichts', async () => {
    const { http, fixture, value } = await open();
    const picker = get<HTMLInputElement>('tax-notice-file');
    Object.defineProperty(picker, 'files', {
      value: [new File(['x'], 'b.png', { type: 'image/png' })],
    });
    URL.createObjectURL = vi.fn(() => 'blob:bescheid');
    URL.revokeObjectURL = vi.fn();
    picker.dispatchEvent(new Event('change'));
    http.expectOne('/api/taxes/draft').flush({ rates: [], unsure: [] });
    await settle(fixture);
    expect(get('tax-notice-result').textContent).toContain('finde ich darin nicht');
    expect(value('tax-amount-income-0')).toBe('1.250,50');
  });

  it('fragt nur beim Steuerberater, bis wann er die Daten will', async () => {
    const { http, fixture, type } = await open({ ...info, rates: [] });
    type('handover-day', '40');
    get('tax-save').click();
    http.expectNone({ method: 'POST', url: '/api/taxes' });
    type('handover-day', '5');
    get('tax-save').click();
    const request = http.expectOne({ method: 'POST', url: '/api/taxes' });
    expect(request.request.body).toEqual({
      year: '2026',
      rates: [],
      filer: 'advisor',
      handoverDay: 5,
    });
    request.flush({ ...info, handoverDay: 5 });
    await settle(fixture);
    get('filer-elster').click();
    await settle(fixture);
    expect(find('handover-day')).toBeNull();
    get('filer-none').click();
    await settle(fixture);
    expect(get('filer-none-note').textContent).toContain('befreit');
  });

  it('schickt keinen unlesbaren Betrag', async () => {
    const { http, fixture, type } = await open();
    type('tax-amount-income-2', '12,345');
    get('tax-save').click();
    await settle(fixture);
    http.expectNone({ method: 'POST', url: '/api/taxes' });
    expect(get('tax-income').textContent).toContain('Bitte einen Betrag wie 1.250,00.');
  });

  it('fragt nur, was auf den Betrieb zutrifft', async () => {
    await open({ ...info, trade: false, vat: false, company: true });
    expect(find('tax-trade')).toBeNull();
    expect(find('filer-advisor')).toBeNull();
    expect(get('no-vat').textContent).toContain('keine Umsatzsteuer');
    expect(get('tax-income').textContent).toContain('Körperschaftsteuer');
    expect(get('tax-income').textContent).not.toContain('Kirchensteuer');
  });
});
