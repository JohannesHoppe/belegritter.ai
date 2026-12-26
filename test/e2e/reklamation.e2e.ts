/** Im Testkonto: die E-Mail zu einer fehlerhaften E-Rechnung lesen, wie Lexware sie dem Lieferanten schicken würde. Verschickt nichts. Legt je Lauf zwei Belege an. Braucht ein angemeldetes Fenster. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import type { Workbench } from '../../src/server/workbench.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { createEInvoice } from '../../testdaten/eRechnung.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';
import { openRealWorkbench } from '../fixtures/realWorkbench.ts';

const run = String(Date.now()).slice(-7), supplier = `Zugwerk ${run} GmbH`, logbook = new Logbook(':memory:');
let api: PublicApi, workbench: Workbench, close = async () => {};
before(async () => {
  api = await openTestAccount();
  ({ workbench, close } = await openRealWorkbench(api, logbook));
});
after(async () => { await close(); logbook.close(); });

/** Lädt eine E-Rechnung hoch und wartet, bis Lexware sie gelesen hat. */
async function upload(number: string, change: (xml: string) => string): Promise<string> {
  const { name, content } = await createEInvoice('XRechnung UBL', { supplier, number, date: '2026-12-20' });
  const { voucherId } = await api.upload(new Uint8Array(Buffer.from(change(Buffer.from(content).toString('utf8')))), name, 'application/xml');
  for (const deadline = Date.now() + 120_000; (await api.get<{ voucherNumber?: string }>(`/vouchers/${voucherId}`)).voucherNumber !== number; await sleep(3000)) assert.ok(Date.now() < deadline, 'Lexware hat den Beleg nach zwei Minuten nicht erkannt.');
  return voucherId;
}

test('Lexware beanstandet die E-Rechnung ohne Käufer, und die E-Mail wird nur gezeigt', async () => {
  const number = `F${run}-1`, voucherId = await upload(number, (xml) => xml.replace(/(<cac:AccountingCustomerParty>[\s\S]*?)<cbc:RegistrationName>[^<]*<\/cbc:RegistrationName>/, '$1<cbc:RegistrationName></cbc:RegistrationName>'));
  const seen = await workbench.previewComplaint({ voucherId, supplier, number });
  assert.ok(seen);
  const { complaint } = seen;
  assert.equal(complaint.to.length, 1);
  assert.match(complaint.subject, new RegExp(number));
  assert.match(complaint.text, /korrigierten Belegs/);
  assert.deepEqual([complaint.attachments, complaint.askedAt], [[`Pruefbericht-${number}.pdf`, `Beleg-${number}.xml`], undefined]);
  // Auch beim zweiten Ansehen hat Lexware nichts verschickt.
  assert.deepEqual(await workbench.previewComplaint({ voucherId, supplier, number }), seen);
  assert.equal(logbook.list().length, 0);
});

test('an einer fehlerfreien E-Rechnung gibt es nichts zu reklamieren', async () => {
  const number = `F${run}-2`;
  assert.equal(await workbench.previewComplaint({ voucherId: await upload(number, (xml) => xml), supplier, number }), undefined);
});
