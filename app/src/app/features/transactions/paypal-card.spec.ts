import { TestBed } from '@angular/core/testing';
import type { PaypalPreview } from '@protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { connect, find, get, settle } from '../../testing';
import { PaypalCard } from './paypal-card';

const preview: PaypalPreview = {
  draft: 'd1',
  from: '2026-10-01',
  to: '2026-10-31',
  count: 3,
  inCents: 112000,
  outCents: 109785,
  feeCents: 2215,
  otherCurrency: 1,
  accounts: ['Rücklagen', 'PayPal'],
};

async function show(stage: 'practice' | 'read' | 'work') {
  const { http } = connect(stage);
  const fixture = TestBed.createComponent(PaypalCard);
  document.body.append(fixture.nativeElement);
  await settle(fixture);
  const choose = async (answer: PaypalPreview) => {
    const picker = { files: [new File(['a'], 'paypal.csv')], value: 'x' };
    void fixture.componentInstance.read(picker as unknown as HTMLInputElement);
    http.expectOne({ method: 'POST', url: '/api/paypal/draft' }).flush(answer);
    await settle(fixture);
  };
  return { http, fixture, choose };
}

describe('PayPal ohne Verbindung', () => {
  afterEach(() => document.body.replaceChildren());

  it('zeigt erst, was im Bericht steht, und liest auf Knopfdruck in das PayPal-Konto ein', async () => {
    const { http, fixture, choose } = await show('work');
    await choose(preview);
    const text = get('paypal-preview').textContent;
    for (const part of ['3 Umsätze', '1.120,00', '22,15', '1 Zahlung in fremder Währung'])
      expect(text?.replace(/\s+/g, ' ')).toContain(part);
    get('paypal-import').click();
    await settle(fixture);
    const request = http.expectOne({ method: 'POST', url: '/api/paypal' });
    expect(request.request.body).toEqual({ draft: 'd1', account: 'PayPal' });
    request.flush({ imported: 1, known: 2 });
    await settle(fixture);
    expect(find('paypal-preview')).toBeNull();
    expect(document.body.textContent).toContain('1 Umsatz ist eingelesen. 2 weitere standen');
  });

  it('wählt kein Konto selbst, wenn keines nach PayPal heißt, und sagt, wenn eines fehlt', async () => {
    const { choose } = await show('work');
    await choose({ ...preview, accounts: ['Rücklagen'] });
    expect(get<HTMLButtonElement>('paypal-import').disabled).toBe(true);
    await choose({ ...preview, accounts: [] });
    expect(find('paypal-import')).toBeNull();
    expect(get('paypal-no-account').textContent).toContain('ohne Online-Anbindung');
  });

  it('nur ansehen: gesperrt; im Übungsbetrieb nicht zu sehen', async () => {
    await show('read');
    expect(get<HTMLButtonElement>('paypal-choose').disabled).toBe(true);
    TestBed.resetTestingModule();
    document.body.replaceChildren();
    await show('practice');
    expect(find('paypal')).toBeNull();
  });
});
