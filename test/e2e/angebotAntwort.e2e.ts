/** Im Testkonto: eintragen, was der Kunde zu einem Angebot gesagt hat. Legt je Lauf ein Angebot an. Braucht ein angemeldetes Fenster. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import type { Workbench } from '../../src/server/workbench.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';
import { openRealWorkbench } from '../fixtures/realWorkbench.ts';

const logbook = new Logbook(':memory:'), customer = 'Probe Antwort';
let api: PublicApi, id: string, workbench: Workbench, close = async () => {};

before(async () => {
  api = await openTestAccount();
  ({ id } = await api.post<{ id: string }>('/quotations?finalize=true', {
    voucherDate: '2026-12-27T00:00:00.000+01:00', expirationDate: '2027-01-27T00:00:00.000+01:00', address: { name: customer, countryCode: 'DE' }, totalPrice: { currency: 'EUR' }, taxConditions: { taxType: 'net' },
    lineItems: [{ type: 'custom', name: 'Probe', quantity: 1, unitName: 'Stück', unitPrice: { currency: 'EUR', netAmount: 100, taxRatePercentage: 19 } }],
  }));
  ({ workbench, close } = await openRealWorkbench(api, logbook));
});
after(async () => { await close(); logbook.close(); });

test('erst angenommen, dann doch abgelehnt', async () => {
  const quote = async () => api.get<{ voucherStatus: string; voucherNumber: string }>(`/quotations/${id}`), { voucherNumber: number } = await quote();
  for (const as of ['accepted', 'rejected'] as const) {
    await workbench.markQuote({ id, number, customer, as });
    assert.equal((await quote()).voucherStatus, as);
  }
  await assert.rejects(workbench.markQuote({ id, number, customer, as: 'rejected' }), /schon als abgelehnt/);
});
