/** Liest alle Belege aller Übungsbetriebe. Braucht keinen Browser und steht deshalb für sich, damit der Lauf daneben weitergeht. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readText } from '../src/core/readText.ts';
import { howPaid } from '../src/core/transfer.ts';
import { readDocument } from '../src/documents/readDocument.ts';
import { textPdf } from '../src/documents/textPdf.ts';
import { gross, lines } from '../src/practice/paper.ts';
import { PracticeLexware } from '../src/practice/practiceLexware.ts';
import { businesses } from '../testdaten/betriebe/alle.ts';

const today = '2026-12-24';

test('jeder Übungsbeleg lässt sich lesen wie ein echter', async () => {
  // Jeder Betrieb wird nur einmal aufgebaut, denn dabei entstehen alle seine Dateien.
  for (const business of Object.values(businesses)) { const lexware = new PracticeLexware({ business, today, read: async () => '' }); for (const told of [...business.booked, ...business.unpaid].map((b) => b.paper).concat(business.waiting, business.inFolder, (business.later ?? []).flatMap((a) => a.papers ?? []))) {
    const paper = lexware.paper(told);
    const text = await readDocument(textPdf(lines(paper, business)), 'ohne-modelle'), read = readText(text, business.company);
    assert.deepEqual([read.supplier, read.number, read.date, read.foreign ?? read.grossCents, read.ibans, read.positions], paper.currency
      ? [paper.supplier, paper.number, paper.date, { currency: paper.currency, cents: gross(paper) }, [], []]
      : [paper.supplier, paper.number, paper.date, gross(paper), paper.iban ? [paper.iban] : [], paper.positions]);
    if (!paper.iban && !paper.currency) assert.equal(howPaid(text), 'paid');
  } }
});
