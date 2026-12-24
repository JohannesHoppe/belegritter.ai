import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { TransactionRow } from '@protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { connect, get, settle } from '../../testing';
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
    expect(get('missing-hint').textContent).toContain('keinen passenden Beleg');
  });
});
