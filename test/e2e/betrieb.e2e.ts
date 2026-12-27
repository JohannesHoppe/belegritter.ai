/** Im Testkonto: Was für ein Betrieb das ist, aus den Einstellungen von Lexware lesen. Ändert nichts. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readTariff } from '../../src/lexware/tariff.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount } from '../../testdaten/testkonto.ts';
import { openRealWorkbench } from '../fixtures/realWorkbench.ts';

test('liest Unternehmenstyp, Gewinnermittlung, Besteuerung und Kontenrahmen aus den Einstellungen', async (t) => {
  const logbook = new Logbook(':memory:'), { page, workbench, close } = await openRealWorkbench(await openTestAccount(), logbook);
  t.after(async () => { await close(); logbook.close(); });
  assert.equal(workbench.companyFacts, undefined);
  await workbench.rereadCompany();
  assert.deepEqual([workbench.companyFacts, workbench.smallBusiness, workbench.taxFree], [{ legalForm: 'Einzelunternehmen', profit: 'cash', vatDue: 'payment', chart: 'SKR 04' }, false, false]);
  const { name, enough } = await readTariff(page);
  assert.match(name, /^Lexware Office/);
  assert.equal(enough, true, 'die Testphase enthält alles');
});
