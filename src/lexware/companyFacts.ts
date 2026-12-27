import type { Page } from 'playwright-core';
import type { CompanyFacts } from '../core/companyFacts.ts';
import { openLexware, unknown } from './transactions.ts';

/** Liest die allgemeinen Einstellungen des Betriebs. Ändert nichts und nimmt nur mit, was für die Buchhaltung zählt. */
export async function readCompanyFacts(page: Page): Promise<CompanyFacts> {
  await openLexware(page, '/settings/#/general');
  const form = page.locator('#selectedOrganizationType'), profitChosen = page.locator('input[name="profitCalculationMethod"]:checked');
  await form.waitFor({ timeout: 20_000 }).catch(() => unknown('Unternehmenstyp in den Einstellungen'));
  // Die Seite steht schon da, bevor Lexware die Werte einträgt. Bis dahin bittet das Feld um eine Angabe, genau wie wenn wirklich nichts eingetragen ist.
  await form.filter({ hasNotText: /^\s*(?:Bitte\b.*)?$/s }).waitFor({ timeout: 20_000 }).catch(() => { throw new Error('In Lexware ist kein Unternehmenstyp eingetragen. Das geht dort unter „Allgemeine Einstellungen“.'); });
  // Die Gewinnermittlung kommt mit dem Unternehmenstyp. Fehlt sie, zählt der Rest trotzdem.
  await profitChosen.waitFor({ state: 'attached', timeout: 5000 }).catch(() => {});
  const legalForm = (await form.innerText()).trim();
  const chosen = (name: string) => page.locator(`input[name="${name}"]`).evaluateAll((all) => all.map((e) => e as HTMLInputElement).find((e) => e.checked)?.value);
  const profit = await chosen('profitCalculationMethod'), vat = await chosen('taxationTypeGroup');
  const chart = (await page.locator('.lx-select-box-view').allInnerTexts()).find((t) => /^\s*SKR\s?\d+\s*$/.test(t))?.trim();
  return {
    legalForm,
    ...(profit === 'CASH_BASIS_ACCOUNTING' ? { profit: 'cash' } : profit === 'ACCRUAL_BASIS_ACCOUNTING' ? { profit: 'balance' } : {}),
    ...(vat === 'TaxationTypeCash' ? { vatDue: 'payment' } : vat === 'TaxationTypeAccrual' ? { vatDue: 'invoice' } : {}),
    ...(chart ? { chart } : {}),
  };
}
