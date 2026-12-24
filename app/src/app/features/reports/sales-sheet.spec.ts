import { TestBed } from '@angular/core/testing';
import type { SalesPreview } from '@protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { connect, find, get } from '../../testing';
import { UiSheetRef } from '../../ui/sheet/ui-sheet';
import { SalesSheet } from './sales-sheet';

const SENTENCE = 'Rechnung an Mühle über drei Stunden Beratung zu 90 €';
const PREVIEW: SalesPreview = {
  draft: 'e1',
  kind: 'invoice',
  customer: 'Mühle Grünwald GmbH',
  items: [{ name: 'Beratung', quantity: 1.5, unit: 'Stunde', unitCents: 9000, cents: 13500 }],
  prices: 'net',
  taxPercent: 19,
  netCents: 13500,
  taxCents: 2565,
  grossCents: 16065,
  date: '2026-12-24',
};

describe('Rechnung oder Angebot', () => {
  afterEach(() => document.body.replaceChildren());

  async function open() {
    const close = vi.fn();
    TestBed.configureTestingModule({ providers: [{ provide: UiSheetRef, useValue: { close } }] });
    const { http } = connect('test');
    const fixture = TestBed.createComponent(SalesSheet);
    document.body.append(fixture.nativeElement);
    fixture.componentInstance.text.setValue(SENTENCE);
    await fixture.whenStable();
    get('sales-read').click();
    const request = http.expectOne('/api/sales/draft');
    expect(request.request.body).toEqual({ text: SENTENCE });
    request.flush(PREVIEW);
    await fixture.whenStable();
    return { http, close, fixture };
  }

  it('zeigt erst alles und legt den Entwurf nach dem Ja an', async () => {
    const { http, close } = await open();
    expect(get('sales-preview').textContent).toContain('Mühle Grünwald GmbH');
    expect(get('sales-preview').textContent).toMatch(/1,5 × 90,00.€ netto \(Stunde\)/);
    expect(get('sales-total').textContent).toMatch(/160,65/);
    http.expectNone('/api/sales');
    get('sales-save').click();
    const request = http.expectOne('/api/sales');
    expect(request.request.body).toEqual({ draft: 'e1' });
    request.flush(null);
    expect(close).toHaveBeenCalled();
  });

  it('bietet nach einem Fehler denselben Entwurf nicht noch einmal an', async () => {
    const { http, close, fixture } = await open();
    get('sales-save').click();
    const answer = { code: 'notBooked', message: 'Bitte nachsehen: Zeitüberschreitung.' };
    http.expectOne('/api/sales').flush(answer, { status: 409, statusText: 'Conflict' });
    await fixture.whenStable();
    expect(get('sales-error').textContent).toContain('Bitte nachsehen');
    expect(find('sales-save')).toBeNull();
    expect(close).not.toHaveBeenCalled();
  });
});
