import type { Page } from 'playwright-core';
import { openLexware, parseAmount, unknown } from './transactions.ts';

const iban = /\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{2,4}){3,8}\b/;

/** Das meiste Geld auf einem einzelnen Bankkonto, aus den Zeilen der Kontenliste. PayPal hat keine IBAN und zählt nicht, ein nicht verbundenes Konto zeigt keinen aktuellen Stand. */
export function mostMoney(rows: string[]): number | undefined {
  const known = rows.filter((r) => iban.test(r) && !r.includes('Nicht verbunden')).flatMap((r) => /[-−]?\d[\d.]*,\d{2}\s*€/.exec(r)?.[0] ?? []).map(parseAmount);
  return known.length > 0 ? Math.max(...known) : undefined;
}

/** Liest den Kontostand, den Lexware unter Finanzen zeigt. Ohne verbundene Bank gibt es keinen. */
export async function readAccountMoney(page: Page): Promise<number | undefined> {
  await openLexware(page, '/fis/app/accounts');
  const rows = page.locator('table tr').filter({ hasText: '€' });
  await rows.first().waitFor({ timeout: 20_000 }).catch(() => unknown('Kontenliste'));
  return mostMoney(await rows.allInnerTexts());
}
