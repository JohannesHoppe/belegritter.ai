import type { FrameLocator, Page } from 'playwright-core';
import { brokenOff, permitting } from '../core/neverPress.ts';
import type { Logbook, Trigger } from '../storage/logbook.ts';
import type { PublicApi } from './publicApi.ts';
import { answered, appears } from './loading.ts';
import { steady } from './sendSales.ts';
import { leavePage, lookAgain, openLexware, unknown, type Assigned } from './transactions.ts';

/** Die E-Mail an den Lieferanten, wie Lexware sie verschicken würde. Genau das bestätigt der Nutzer. */
export interface Complaint {
  voucherId: string; supplier: string; number: string;
  /** Zählt in Lexware bei jeder Änderung am Beleg hoch. */
  version: number;
  to: string[]; subject: string; text: string; attachments: string[];
  /** Wann Lexware zuletzt eine Korrektur angefordert hat, auf die Minute, etwa „26.12.2026 um 10:15 Uhr“. */
  askedAt?: string;
}
type Api = Pick<PublicApi, 'get'>;
type Shown = Pick<Complaint, 'to' | 'subject' | 'text' | 'attachments'>;
const frame = 'iframe[src*="customermail/compose"]';
const version = async (api: Api, id: string) => (await api.get<{ version: number }>(`/vouchers/${encodeURIComponent(id)}`)).version;

/** Öffnet die Belegprüfung. Zurück kommt nichts, wenn Lexware an der E-Rechnung keinen Fehler sieht, der eine Korrektur braucht. */
async function openCheck(page: Page, voucherId: string, hintMs: number): Promise<{ form: FrameLocator; askedAt?: string } | undefined> {
  // Zwischen zwei Belegen ändert sich nur der Teil hinter dem „#“, dann lüde der Browser nichts neu.
  await leavePage(page);
  const checked = answered(page, (url) => url.pathname.endsWith('/rectificationprocess/hint'), hintMs + 30_000);
  await openLexware(page, `/permalink/vouchers/edit/${encodeURIComponent(voucherId)}`);
  const form = page.frameLocator('iframe[src*="voucher-editor"]');
  await form.getByRole('button', { name: /^speichern \+ schließen$/i }).waitFor({ timeout: 30_000 }).catch(() => unknown('Beleg zum Bearbeiten'));
  const hint = form.getByText('Belegkorrektur öffnen', { exact: true });
  // Lexware prüft die Datei nach dem Öffnen, der Hinweis kommt deshalb später als das Formular. Dass er fehlt, zählt erst nach dem Ergebnis der Prüfung.
  await checked.catch((cause: unknown) => { throw new Error('Lexware sagt gerade nicht, ob mit dieser E-Rechnung etwas nicht stimmt. Versuch es bitte in ein paar Minuten noch einmal.', { cause }); });
  if (!await appears(hint, 3000)) return undefined;
  await hint.click({ timeout: 10_000 });
  await form.getByText('Korrekturprozess', { exact: true }).waitFor({ timeout: 15_000 }).catch(() => unknown('Fenster „Belegprüfung“'));
  const step = await form.getByText(/^(Übermittle den Prüfbericht|Eine Korrekturanfrage wurde)/).first().innerText({ timeout: 10_000 }).catch(() => unknown('Schritt „Korrektur anfordern“'));
  const askedAt = /zuletzt am (.+?) per E-Mail/.exec(step)?.[1];
  return { form, ...(askedAt ? { askedAt } : {}) };
}

async function openMail(page: Page, form: FrameLocator): Promise<FrameLocator> {
  await form.getByRole('button', { name: /^korrektur anfordern$/i }).last().click({ timeout: 10_000 });
  // Die E-Mail liegt in einem Rahmen innerhalb des Rahmens mit dem Beleg.
  const mail = form.frameLocator(frame);
  await mail.getByTestId('submit-button').waitFor({ timeout: 30_000 }).catch(() => unknown('Fenster „Korrektur anfordern“'));
  return mail;
}

async function readMail(mail: FrameLocator): Promise<Shown> {
  const field = (name: string) => mail.locator(`[name=${name}]`).inputValue({ timeout: 10_000 }).catch(() => unknown(`Feld „${name}“ der E-Mail`));
  const shown = await steady(async () => {
    const [subject, body, signature] = [await field('subject'), await field('body'), await field('signature')];
    return {
      to: (await mail.getByRole('button').filter({ hasText: '@' }).allInnerTexts()).map((t) => t.trim()), subject: subject.trim(),
      text: [body, signature].map((t) => t.trim()).filter(Boolean).join('\n\n'), attachments: (await mail.getByText(/^\S.*\.(pdf|xml)$/i).allInnerTexts()).map((t) => t.trim()),
    };
  }, ({ subject, attachments }) => subject !== '' && attachments.length > 0);
  return shown ?? unknown('Betreff und Anhang der E-Mail');
}

const cancel = (mail: FrameLocator) => mail.getByTestId('cancel-button').click({ timeout: 10_000 });

/** Zeigt, was Lexware dem Lieferanten schreiben würde, und schließt das Fenster wieder. */
export async function previewComplaint(page: Page, api: Api, { voucherId, supplier, number }: Pick<Complaint, 'voucherId' | 'supplier' | 'number'>, hintMs = 12_000): Promise<Complaint | undefined> {
  const before = await version(api, voucherId), check = await openCheck(page, voucherId, hintMs);
  if (!check) return undefined;
  const mail = await openMail(page, check.form), shown = await readMail(mail);
  await cancel(mail);
  return { voucherId, supplier, number, version: before, ...shown, ...(check.askedAt ? { askedAt: check.askedAt } : {}) };
}

/** Verschickt genau das, was der Nutzer gesehen hat. Steht im Fenster inzwischen etwas anderes, geht nichts hinaus. */
export async function sendComplaint(page: Page, api: Api, logbook: Logbook, complaint: Complaint, trigger: Trigger & { kind: 'user' }, { waitMs = 60_000, hintMs = 12_000 } = {}): Promise<Assigned> {
  const { voucherId, supplier, number, to, subject, text, attachments, askedAt } = complaint;
  const changed = (): never => { throw new Error('Nicht verschickt: In Lexware steht inzwischen etwas anderes, als ich dir gezeigt habe. Sag es mir bitte noch einmal, dann zeige ich dir den neuen Stand.'); };
  if (to.length === 0) throw new Error('Nicht verschickt: In der E-Mail steht kein Empfänger.');
  if (await version(api, voucherId) !== complaint.version) changed();
  const check = await openCheck(page, voucherId, hintMs) ?? changed();
  if (check.askedAt !== askedAt) changed();
  const mail = await openMail(page, check.form);
  if (JSON.stringify(await readMail(mail)) !== JSON.stringify({ to, subject, text, attachments })) { await cancel(mail); changed(); }

  const entry = logbook.intend({ mail: { id: voucherId, kind: 'complaint', to, subject, text }, subject: `${supplier}, Reklamation zu ${number}`, trigger, reason: 'Von dir bestätigt.' });
  let result: Assigned;
  try {
    await permitting('Senden', () => mail.getByTestId('submit-button').click({ timeout: 10_000 }));
    await check.form.locator(frame).waitFor({ state: 'detached', timeout: waitMs }).catch(() => {});
    // Dass sich das Fenster schließt, sagt noch nichts. Es zählt nur, ob in der Belegprüfung ein neuer Zeitpunkt steht.
    result = await lookAgain(waitMs, 'In der Belegprüfung führt Lexware die Anfrage bisher nicht auf.', async () => {
      const now = (await openCheck(page, voucherId, hintMs))?.askedAt;
      return { outcome: now !== undefined && now !== askedAt ? 'done' : 'failed', detail: '' };
    });
  } catch (error) {
    // Auch nach einem Fehler kann die E-Mail unterwegs sein. Nur ein Klick, der nie stattfand, ist sicher gescheitert.
    result = brokenOff(error);
  }
  return logbook.finish(entry, result);
}
