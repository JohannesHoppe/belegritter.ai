import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { ReceiptRow, Stage } from '@protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { connect, find, get, settle } from '../../testing';
import { UiSheet } from '../../ui/sheet/ui-sheet';
import { ReceiptSheet } from './receipt-sheet';
import { ReceiptsPage } from './receipts';

const row = (id: string, state: ReceiptRow['state']): ReceiptRow => ({
  id,
  supplier: id,
  grossCents: 11900,
  state,
  shares: [
    { category: 'Porto', grossCents: 4760, taxPercent: 19 },
    { category: 'Bürobedarf', grossCents: 7140, taxPercent: 7 },
  ],
  reason: 'Passt zur Regel.',
});

describe('Belege', () => {
  afterEach(() => document.body.replaceChildren());

  it('trennt offene von erledigten', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const { http, events } = connect('work');
    events.send({ type: 'changed', what: ['receipts'] });
    http
      .expectOne('/api/receipts')
      .flush([
        row('Wartend', 'waiting'),
        row('Fraglich', 'question'),
        row('Klar', 'clear'),
        row('Gebucht GmbH', 'booked'),
        row('Selbst', 'left'),
      ]);
    const fixture = TestBed.createComponent(ReceiptsPage);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    const shown = () =>
      ['Wartend', 'Fraglich', 'Klar', 'Gebucht GmbH', 'Selbst'].filter((name) =>
        get('receipts').textContent.includes(name),
      );
    expect(shown()).toEqual(['Wartend', 'Fraglich', 'Klar']);
    get('view-done').click();
    await settle(fixture);
    expect(shown()).toEqual(['Gebucht GmbH']);
    expect(get('view-left').textContent).toContain('Bei dir (1)');
    get('view-left').click();
    await settle(fixture);
    expect(shown()).toEqual(['Selbst']);
    get('view-all').click();
    await settle(fixture);
    expect(shown()).toHaveLength(5);
  });

  async function openSheet(receipt: ReceiptRow, stage: Stage = 'work') {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const server = connect(stage);
    TestBed.inject(UiSheet).open(ReceiptSheet, receipt);
    await vi.waitFor(() => get('receipt-reason'));
    return server;
  }

  it('zeigt die Aufteilung mit Betrag und Steuer und bucht genau diesen Beleg', async () => {
    const { http } = await openSheet(row('b1', 'clear'));
    const shares = [...document.querySelectorAll('app-shares li')].map((li) =>
      [...li.children].map((part) => part.textContent.replace(/\s+/g, ' ')),
    );
    expect(shares).toEqual([
      ['Porto', '19 % USt.', '47,60 €'],
      ['Bürobedarf', '7 % USt.', '71,40 €'],
    ]);
    get('receipt-book').click();
    expect(http.expectOne('/api/jobs').request.body).toEqual({
      job: 'bookReceipts',
      receipt: 'b1',
    });
  });

  it('nur ansehen: Buchen ist gesperrt', async () => {
    await openSheet(row('b1', 'clear'), 'read');
    expect(get<HTMLButtonElement>('receipt-book').disabled).toBe(true);
  });

  it.each(['question', 'booked', 'left'] as const)(
    'im Stand „%s“ gibt es hier nichts zu buchen',
    async (state) => {
      await openSheet(row('b1', state));
      expect(find('receipt-book')).toBeNull();
    },
  );
});
