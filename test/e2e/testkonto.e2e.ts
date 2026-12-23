/** Ende zu Ende gegen das Lexware-Testkonto: Scans hochladen, erkennen lassen, nach Regeln einordnen, buchen, zurücklesen. */
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { decide, type Booked, type Receipt } from '../../src/core/decide.ts';
import { containsName } from '../../src/core/rules.ts';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import { grossCents, receipts, type Receipt as Invented } from '../../testdaten/belege.ts';
import { rules } from '../../testdaten/regeln.ts';
import { createScans, type Scan } from '../../testdaten/scans.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';

interface Listed { id: string; voucherType: string; voucherStatus: string; voucherNumber?: string; voucherDate?: string; contactName?: string; totalAmount?: number }
interface Item { amount: number; taxAmount: number; taxRatePercent: number; categoryId: string }
interface Voucher { voucherStatus: string; totalGrossAmount: number; voucherItems: Item[]; files: string[]; [key: string]: unknown }

let api: PublicApi;
const uploaded = new Map<string, { scan: Scan; listed: Listed }>();

before(async () => {
  api = await openTestAccount();
  const wanted = receipts.map((receipt, i) => ({ receipt, level: i % 2 ? 'schlecht' as const : 'schief' as const }));
  const scans = await createScans(wanted, Date.now() % 1_000_000_000);
  const ids = new Map<string, Scan>();
  for (const scan of scans) ids.set((await api.upload(scan.jpeg, `${scan.receipt.file}.jpg`, 'image/jpeg')).voucherId, scan);

  const deadline = Date.now() + 240_000;
  while (uploaded.size < ids.size) {
    assert.ok(Date.now() < deadline, `Lexware hat nach vier Minuten erst ${uploaded.size} von ${ids.size} Scans erkannt.`);
    const { content } = await api.get<{ content: Listed[] }>('/voucherlist?voucherType=any&voucherStatus=any&size=100&sort=createdDate,DESC');
    for (const listed of content) {
      const scan = ids.get(listed.id);
      if (scan && listed.voucherStatus !== 'blank') uploaded.set(scan.receipt.scenario, { scan, listed });
    }
    await sleep(3000);
  }
});

test('Lexware liest Betrag und Datum aller Scans, Nummer und Lieferant fast aller', (t) => {
  let numbers = 0;
  let suppliers = 0;
  for (const { scan: { receipt }, listed } of uploaded.values()) {
    assert.equal(Math.round((listed.totalAmount ?? 0) * 100), Math.abs(grossCents(receipt)), receipt.file);
    assert.equal(listed.voucherDate?.slice(0, 10), receipt.date, receipt.file);
    numbers += Number(listed.voucherNumber === receipt.number);
    suppliers += Number(containsName(listed.contactName ?? '', receipt.supplier.name));
  }
  t.diagnostic(`Belegnummern ${numbers}/10, Lieferanten ${suppliers}/10`);
  assert.ok(numbers >= 8 && suppliers >= 8, `Belegnummern ${numbers}/10, Lieferanten ${suppliers}/10`);
});

test('A4: zwei Kategorien mit zwei Steuersätzen buchen und unverändert zurücklesen', async () => {
  const { listed, scan } = uploaded.get('A4')!;
  const decision = decide(known(scan.receipt, listed), { rules, booked: history(scan.receipt), today: '2026-12-23' });
  assert.deepEqual(decision.questions, []);

  const categories = await api.get<{ id: string; name: string; type: string }[]>('/posting-categories');
  const voucherItems = decision.shares.map((share): Item => {
    const matching = categories.filter((c) => c.type === 'outgo' && c.name === share.category);
    assert.equal(matching.length, 1, `Kategorie ${share.category}`);
    const taxCents = share.grossCents - Math.round((share.grossCents * 100) / (100 + share.taxPercent));
    return { amount: share.grossCents / 100, taxAmount: taxCents / 100, taxRatePercent: share.taxPercent, categoryId: matching[0]!.id };
  });

  const { id: _, organizationId: __, createdDate: ___, updatedDate: ____, ...current } = await api.get<Voucher>(`/vouchers/${listed.id}`);
  const totalTaxAmount = voucherItems.reduce((sum, i) => sum + Math.round(i.taxAmount * 100), 0) / 100;
  await api.put(`/vouchers/${listed.id}`, { ...current, voucherStatus: 'open', useCollectiveContact: true, totalTaxAmount, voucherItems });

  const saved = await api.get<Voucher>(`/vouchers/${listed.id}`);
  const order = (items: Item[]) => items.map((i) => [i.taxRatePercent, i.amount, i.taxAmount, i.categoryId]).sort();
  assert.equal(saved.voucherStatus, 'open');
  assert.equal(saved.totalGrossAmount, current.totalGrossAmount);
  assert.deepEqual(saved.files, current.files);
  assert.deepEqual(order(saved.voucherItems), order(voucherItems));
});

/** Lieferant, Nummer, Datum und Betrag stammen aus Lexware. Positionen und IBAN nennt Lexware nicht, sie kommen aus der Beschreibung. */
function known(receipt: Invented, listed: Listed): Receipt {
  return {
    id: listed.id, kind: 'invoice', supplier: listed.contactName!, number: listed.voucherNumber!, date: listed.voucherDate!.slice(0, 10),
    grossCents: Math.round(listed.totalAmount! * 100), positions: receipt.positions, ibans: receipt.supplier.iban ? [receipt.supplier.iban] : [],
  };
}

const history = (receipt: Invented): Booked[] => [18000, 24050, 41200].map((cents, i) => ({
  id: `alt-${i}`, kind: 'invoice', supplier: receipt.supplier.name, number: `ALT-${i}`, date: `2026-0${i + 7}-10`, grossCents: cents,
  ibans: receipt.supplier.iban ? [receipt.supplier.iban] : [], positions: [], categories: ['Materialeinkauf', 'Zeitschriften/Bücher'],
}));
