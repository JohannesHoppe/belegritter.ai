import { open } from 'node:fs/promises';
import { join } from 'node:path';
import type { Locator, Page } from 'playwright-core';

/** Was eine Persona tun kann: sehen, klicken, tippen, eine Taste drücken, Dateien aussuchen, warten. Mehr kann ein Mensch vor dem Bildschirm auch nicht. */
export type Wish = { do: 'sieh' | 'warte' } | { do: 'klick' | 'taste' | 'datei' | 'breite'; what: string; nth?: number } | { do: 'tippe'; what: string; text: string; nth?: number };

const fields = ['textbox', 'searchbox', 'combobox', 'spinbutton'] as const;
const controls = ['button', 'link', 'tab', 'checkbox', 'radio', 'switch', 'menuitem', 'option', ...fields] as const;
const any = (all: Locator[]) => all.reduce((a, b) => a.or(b)).filter({ visible: true });

/** Alles heißt so, wie es auf dem Bildschirm oder für einen Screenreader heißt. Bloßer Text zählt nur, wenn es kein Bedienelement mit diesem Namen gibt. */
async function find(page: Page, what: string, nth: number | undefined, typing = false): Promise<Locator> {
  const named = any((typing ? fields : controls).map((role) => page.getByRole(role, { name: what, exact: true })));
  const all = typing || await named.count() ? named : any([page.getByText(what, { exact: true })]), count = await all.count();
  if (count === 0) throw new Error(`„${what}“ sehe ich nicht. Nimm die Beschriftung genau so, wie sie dasteht.`);
  if (count > 1 && nth === undefined) throw new Error(`„${what}“ steht ${count}-mal da. Sag mit einer Zahl dahinter, welches du meinst (1 ist das oberste).`);
  return all.nth((nth ?? 1) - 1);
}

/** Der Bildschirm als Text, dazu ein Bild. Laufendes steht dabei, damit niemand zu früh weiterklickt. */
async function seen(page: Page, directory: string): Promise<string> {
  const picture = join(directory, 'bildschirm.png');
  await page.screenshot({ path: picture });
  return `${await page.locator('body').ariaSnapshot()}\n\nBild: ${picture}`;
}

export async function act(page: Page, directory: string, wish: Wish): Promise<string> {
  switch (wish.do) {
    case 'sieh': break;
    case 'warte': await page.waitForTimeout(5000); break;
    case 'breite': await page.setViewportSize({ width: Number(wish.what), height: 850 }); break;
    case 'taste': await page.keyboard.press(wish.what); break;
    case 'klick': await (await find(page, wish.what, wish.nth)).click({ timeout: 5000 }); break;
    case 'tippe': await (await find(page, wish.what, wish.nth, true)).fill(wish.text, { timeout: 5000 }); break;
    case 'datei': await page.locator('input[type=file]').first().setInputFiles(wish.what.split(','), { timeout: 5000 }); break;
  }
  await page.waitForTimeout(700);
  return seen(page, directory);
}

/** Schreibt jeden Handgriff mit Uhrzeit auf. Daraus ergeben sich Klicks, Fehlversuche und Dauer. */
export async function journal(file: string): Promise<{ log: (entry: object) => void; close: () => Promise<void> }> {
  const out = await open(file, 'a');
  let last = Promise.resolve();
  return { log: (entry) => { last = last.then(async () => { await out.write(`${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`); }); }, close: async () => { await last; await out.close(); } };
}
