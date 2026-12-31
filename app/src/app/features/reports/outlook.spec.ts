import { TestBed } from '@angular/core/testing';
import type { OutlookRow } from '@protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { connect, find, get, settle } from '../../testing';
import { Outlook } from './outlook';

/** Noch ohne Kontostand und ohne einen ganzen Monat. */
const known: OutlookRow = {
  read: true,
  costs: [
    { name: 'Miete', cents: 85000, every: 1, next: '2027-01-01' },
    { name: 'Stadtwerke', cents: 12000, varies: true, every: 3, next: '2027-01-15' },
  ],
  monthlyCents: 89000,
  dueCents: 20000,
};
const money = { cents: 300000, day: '2026-12-24' };
const row: OutlookRow = {
  ...known,
  money,
  until: '2027-02-14',
  next: 'Miete',
  paid: { cents: 50000 },
  otherCents: 40000,
};

describe('Vorschau', () => {
  afterEach(() => document.body.replaceChildren());

  it('sagt, wie lange das Geld reicht, und nennt die festen Kosten', async () => {
    const { http, events } = connect('read');
    const answer = async (outlook: OutlookRow) => {
      events.send({ type: 'changed', what: ['reports'] });
      http
        .expectOne({ method: 'GET', url: '/api/reports' })
        .flush({ invoices: [], months: [], outlook });
      await settle(fixture);
    };
    const fixture = TestBed.createComponent(Outlook);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    expect(get('outlook-unread')).toBeTruthy();
    expect(get('job-readTransactions')).toBeTruthy();

    await answer(row);
    expect(get('outlook').textContent).toContain('Dein Geld reicht bis zum 14.02.2027');
    expect(get('outlook').textContent).toContain('Danach steht an: Miete.');
    expect(get('outlook-paid').textContent).toContain('länger als ein Jahr');
    expect(get('costs').textContent).toMatch(/Miete\s+jeden Monat, wieder um den 01.01.2027/);
    expect(get('costs').textContent).toMatch(/bis zu 120,00.€/);
    expect(find('job-readTransactions')).toBeNull();

    await answer({ ...row, until: '2026-12-23' });
    expect(get('outlook').textContent).toContain('reicht gerade nicht für alles');

    await answer({ ...known, money });
    expect(get('outlook-short').textContent).toContain('mindestens einem ganzen Monat');
    expect(get('outlook').textContent).not.toContain('sonst im Monat');

    await answer({ ...known, costs: [] });
    expect(get('outlook').textContent).toContain('keinen aktuellen Kontostand');
    expect(get('job-readTransactions')).toBeTruthy();
    expect(get('costs').textContent).toContain('Noch erkennt der Belegritter keine');
  });
});
