import type { Page } from 'playwright-core';
import type { Balance } from '../core/balance.ts';
import { isClosed } from '../core/words.ts';
import { openLexware, parseAmount, unknown } from './transactions.ts';

const path = '/accounting/trial-balance';
/** So heißt das Kassenkonto in beiden Kontenrahmen. */
const cashAccount = 'Kasse';

interface Listed { number: string; name: string; opening: string }

/** Im Soll steht bei Bank und Kasse, was da ist, im Haben, was fehlt. */
function signed(text: string): number {
  const m = /^(.*€)\s*([SH])$/s.exec(text.trim()) ?? unknown('Saldenvortrag');
  return parseAmount(m[1]!) * (m[2] === 'S' ? 1 : -1);
}

/** Lange Listen zeichnet die Seite nur dort, wo man gerade hinsieht. Diese hat keinen Zähler, sie endet, wo es nicht weitergeht. */
async function listAccounts(page: Page): Promise<Listed[]> {
  const rows = page.locator('[role=row][data-id]'), scroller = page.locator('.MuiDataGrid-virtualScroller').first();
  await rows.first().waitFor({ timeout: 30_000 }).catch(() => unknown('Konten in der Saldenliste'));
  const found = new Map<string, Listed>();
  for (let last = -1; ;) {
    for (const row of await rows.evaluateAll((all) => all.map((r) => {
      const cell = (field: string) => r.querySelector(`[data-field="${field}"]`)?.textContent.trim() ?? '';
      return { number: cell('account'), name: cell('accountName'), opening: cell('openingBalanceAmount') };
    }))) if (/^\d+$/.test(row.number)) found.set(row.number, row);
    const at = await scroller.evaluate((e) => { e.scrollTop += e.clientHeight / 2; return e.scrollTop; });
    if (at === last) return [...found.values()];
    last = at;
    await page.waitForFunction(() => {
      const box = document.querySelector('.MuiDataGrid-virtualScroller')!, { bottom, top } = box.getBoundingClientRect(), drawn = [...box.querySelectorAll('[role=row][data-id]')].map((r) => r.getBoundingClientRect().bottom);
      // Bis zum unteren Rand sind Zeilen gezeichnet. Eine halbe Zeile und die Rollleiste dürfen fehlen.
      return Math.max(...drawn) >= Math.min(bottom, top - box.scrollTop + box.scrollHeight) - 60;
    }, undefined, { timeout: 20_000 }).catch((error: unknown) => { if (isClosed(error)) throw error; unknown('Zeilen in der Saldenliste'); });
  }
}

/** Die Salden der genannten Bankkonten und der Kasse am Ende des Monats `JJJJ-MM`, wie sie in den Büchern stehen. `booked`: Auf diese Konten ist im selben Jahr schon etwas gebucht. Liest nur. */
export async function readBalances(page: Page, month: string, names: string[], booked: ReadonlySet<string> = new Set()): Promise<Balance[]> {
  const period = `${month.slice(5)}.${month.slice(0, 4)}`;
  await openLexware(page, `${path}?period=${period}`);
  // Lexware stellt nach und nach auf diese Seite um. Bis dahin gibt es sie im Konto nicht.
  await page.getByRole('heading', { name: 'Summen- und Saldenliste' }).waitFor({ timeout: 20_000 }).catch(() => { throw new Error('In deinem Lexware finde ich die Summen- und Saldenliste nicht. Vermutlich hat es noch die frühere Kontenübersicht, die kann ich nicht lesen.'); });
  const listed = await listAccounts(page), result: Balance[] = [];
  for (const name of [...names, cashAccount]) {
    const matches = listed.filter((l) => l.name === name);
    if (matches.length > 1) unknown(`mehrere Konten mit dem Namen „${name}“`);
    const [account] = matches;
    if (!account && booked.has(name)) unknown(`Konto „${name}“ in der Saldenliste`);
    // Ein Konto, auf das noch nie gebucht wurde, fehlt in der Liste.
    if (!account) { if (name !== cashAccount) result.push({ account: name, cash: false, openingCents: 0, bookedCents: 0 }); continue; }
    await openLexware(page, `${path}/item/${account.number}?period=${period}`);
    await page.getByRole('heading', { name: `Konto ${account.number}` }).waitFor({ timeout: 20_000 }).catch(() => unknown(`Kontoblatt ${account.number}`));
    const total = page.locator('[role=row]').filter({ has: page.locator('[data-field=date]').getByText('Saldo', { exact: true }) });
    await total.waitFor({ timeout: 20_000 }).catch(() => unknown('Saldo im Kontoblatt'));
    const [debit = '', credit = ''] = await Promise.all(['debitAmount', 'creditAmount'].map(async (f) => (await total.locator(`[data-field=${f}]`).innerText({ timeout: 10_000 })).trim()));
    if ((debit === '') === (credit === '')) unknown('Saldo im Kontoblatt');
    result.push({ account: name, cash: name === cashAccount, openingCents: signed(account.opening), bookedCents: debit ? parseAmount(debit) : -parseAmount(credit) });
  }
  return result;
}
