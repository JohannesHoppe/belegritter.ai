import { TestBed } from '@angular/core/testing';
import type { SalesPreview, Stage } from '@protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RUNNING, connect, find, get } from '../../testing';
import { UiSheetRef } from '../../ui/sheet/ui-sheet';
import { UiToast } from '../../ui/toast/ui-toast';
import { SalesSheet } from './sales-sheet';

const SENTENCE = 'Rechnung an Mühle über drei Stunden Beratung zu 90 €';
const PREVIEW: SalesPreview = {
  draft: 'e1',
  kind: 'invoice',
  customer: 'Mühle Grünwald GmbH',
  items: [
    {
      name: 'Beratung',
      quantity: 1.5,
      unit: 'Stunde',
      unitCents: 9000,
      cents: 13500,
      discountPercent: 5,
    },
  ],
  discount: { percent: 10, cents: 1350 },
  prices: 'net',
  taxPercent: 19,
  netCents: 13500,
  taxCents: 2565,
  grossCents: 16065,
  date: '2026-12-24',
};

describe('Rechnung oder Angebot', () => {
  afterEach(() => document.body.replaceChildren());

  async function open(stage: Stage = 'work') {
    const close = vi.fn();
    TestBed.configureTestingModule({ providers: [{ provide: UiSheetRef, useValue: { close } }] });
    const { http, events } = connect(stage);
    const fixture = TestBed.createComponent(SalesSheet);
    document.body.append(fixture.nativeElement);
    fixture.componentInstance.text.setValue(SENTENCE);
    await fixture.whenStable();
    get('sales-read').click();
    const request = http.expectOne('/api/sales/draft');
    expect(request.request.body).toEqual({ text: SENTENCE });
    request.flush(PREVIEW);
    await fixture.whenStable();
    return { http, events, close, fixture };
  }

  it('zeigt erst alles und legt den Entwurf nach dem Ja an', async () => {
    const { http, close } = await open();
    expect(get('sales-preview').textContent).toContain('Mühle Grünwald GmbH');
    expect(get('sales-preview').textContent).toMatch(
      /1,5 × 90,00.€ netto \(Stunde\)\s+abzüglich 5 % Rabatt/,
    );
    expect(get('sales-preview').textContent).toMatch(/Rabatt auf alles\s+\(10 %\)\s+-13,50.€/);
    expect(get('sales-total').textContent).toMatch(/160,65/);
    http.expectNone('/api/sales');
    get('sales-save').click();
    const request = http.expectOne('/api/sales');
    expect(request.request.body).toEqual({ draft: 'e1' });
    request.flush(null);
    expect(close).toHaveBeenCalled();
  });

  it('nur ansehen: lesen geht, anlegen nicht', async () => {
    const { http } = await open('read');
    expect(get<HTMLButtonElement>('sales-save').disabled).toBe(true);
    get('sales-form').dispatchEvent(new Event('submit'));
    http.expectNone('/api/sales');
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

  it('schließt man beim Anlegen, kommt das Ergebnis als Meldung', async () => {
    const { http, close, fixture } = await open();
    const toast = TestBed.inject(UiToast);
    const success = vi.spyOn(toast, 'success');
    get('sales-save').click();
    const request = http.expectOne('/api/sales');
    fixture.destroy();
    expect(request.cancelled).toBe(false);
    request.flush(null);
    expect(success).toHaveBeenCalledOnce();
    expect(close).not.toHaveBeenCalled();
  });

  it('läuft gerade etwas anderes, bleibt die Vorschau gültig', async () => {
    const { http, events, fixture } = await open();
    events.activity({ running: RUNNING });
    await fixture.whenStable();
    expect(get<HTMLButtonElement>('sales-save').disabled).toBe(true);
    events.activity({});
    await fixture.whenStable();
    get('sales-save').click();
    http
      .expectOne('/api/sales')
      .flush({ code: 'busy', message: 'Es läuft schon etwas.' }, { status: 409, statusText: '' });
    await fixture.whenStable();
    expect(find('sales-save')).not.toBeNull();
  });
});
