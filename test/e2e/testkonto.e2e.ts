/** Ende zu Ende gegen das Lexware-Testkonto: Scans hochladen, erkennen lassen, nach Regeln einordnen, buchen, zurücklesen. */
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { decide, type Booked, type Receipt } from '../../src/core/decide.ts';
import { containsName } from '../../src/core/rules.ts';
import { bookVoucher } from '../../src/lexware/bookVoucher.ts';
import type { PublicApi } from '../../src/lexware/publicApi.ts';
import { Logbook, type LogEntry } from '../../src/storage/logbook.ts';
import { grossCents, receipts, type Receipt as Invented } from '../../testdaten/belege.ts';
import { rules } from '../../testdaten/regeln.ts';
import { createScans, type Scan } from '../../testdaten/scans.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';

interface Listed { id: string; voucherType: string; voucherStatus: string; voucherNumber?: string; voucherDate?: string; contactName?: string; totalAmount?: number }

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

test('A4: zwei Kategorien mit zwei Steuersätzen buchen und unverändert zurücklesen, mit Logbuch', async () => {
  const { listed, scan } = uploaded.get('A4')!;
  const decision = decide(known(scan.receipt, listed), { rules, booked: history(scan.receipt), today: '2026-12-23' });
  assert.deepEqual(decision.questions, []);

  const logbook = new Logbook(':memory:');
  const booking = { voucherId: listed.id, supplier: listed.contactName!, shares: decision.shares, trigger: { kind: 'user' as const, device: 'desktop' as const }, reason: 'Test' };
  const { files } = await api.get<{ files: string[] }>(`/vouchers/${listed.id}`);
  assert.deepEqual(await bookVoucher(api, logbook, booking), { entry: 1, outcome: 'done', detail: '' });

  const saved = await api.get<{ files: string[]; voucherStatus: string; voucherItems: { categoryId: string; amount: number; taxRatePercent: number }[] }>(`/vouchers/${listed.id}`);
  assert.deepEqual(saved.files, files);
  // Unabhängig vom Logbuch nachgesehen: Was steht wirklich in Lexware?
  const categories = await api.get<{ id: string; name: string }[]>('/posting-categories');
  assert.deepEqual(saved.voucherItems.map((i) => [categories.find((c) => c.id === i.categoryId)?.name, i.taxRatePercent, i.amount]), [['Materialeinkauf', 19, 255.26], ['Zeitschriften/Bücher', 7, 50]]);
  const [entry] = logbook.list() as LogEntry[];
  assert.deepEqual([entry!.before.status, entry!.after.status], ['unchecked', 'open']);
  assert.deepEqual(entry!.after.items.map((i) => [i.category, i.taxPercent, i.grossCents]), [['Materialeinkauf', 19, 25526], ['Zeitschriften/Bücher', 7, 5000]]);
  await assert.rejects(bookVoucher(api, logbook, booking), /schon genau so gebucht/);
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
