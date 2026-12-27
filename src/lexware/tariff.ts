import type { Page } from 'playwright-core';
import { tariffFrom, type Tariff } from '../core/tariff.ts';
import { overheard } from './loading.ts';
import { openLexware, unknown } from './transactions.ts';

/** Liest unter „Mein Vertrag“, welche Version gebucht ist. Ändert und bestellt nichts. */
export async function readTariff(page: Page): Promise<Tariff> {
  // Die Seite holt sich selbst, welche Funktionen zum Vertrag gehören. Darauf ist mehr Verlass als auf Namen, die sich ändern.
  const contract = overheard(page, (url) => url.pathname.endsWith('/subscription/pactum-rest/subscription/v1'), 15_000);
  await openLexware(page, '/subscription/contracts/account');
  // Dahinter steht, bis wann der Vertrag läuft. Nur das erste Feld nennt die Version.
  const shown = page.locator('.ContractItemsGrid-container span').first().filter({ hasText: /\S/ });
  await shown.waitFor({ timeout: 20_000 }).catch(() => unknown('Version unter „Mein Vertrag“'));
  const name = (await shown.innerText()).replace(/\s+/g, ' ').trim();
  const features = await contract.then((c) => (c as { businessFeatures?: unknown } | null)?.businessFeatures, () => undefined);
  return tariffFrom(name, Array.isArray(features) ? features.map(String) : undefined) ?? unknown('Version unter „Mein Vertrag“');
}
