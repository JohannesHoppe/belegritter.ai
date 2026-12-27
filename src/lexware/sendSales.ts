import { setTimeout as sleep } from 'node:timers/promises';
import type { FrameLocator, Page } from 'playwright-core';
import { dayOf, german } from '../core/day.ts';
import { euro } from '../core/decide.ts';
import { NeverPressed, permitting } from '../core/neverPress.ts';
import { explain } from '../core/words.ts';
import type { Logbook, Trigger } from '../storage/logbook.ts';
import type { PublicApi } from './publicApi.ts';
import { lookAgain, openLexware, unknown, type Assigned } from './transactions.ts';

/** Belege an Kunden, die Belegritter fertigstellen kann. Eine Mahnung gehört nicht dazu, sie bleibt in Lexware immer ein Entwurf. */
export type SalesKind = 'invoice' | 'quotation' | 'orderConfirmation' | 'deliveryNote' | 'creditNote' | 'downPayment';
export interface MailOrder { id: string; kind: SalesKind | 'dunning' }
/** Die E-Mail, wie Lexware sie verschicken würde. Genau das bestätigt der Nutzer. */
export interface MailPreview extends MailOrder {
  number: string; customer: string; /** Ein Lieferschein nennt keine Beträge, dort steht 0. */ grossCents: number;
  /** Ein Entwurf wird mit dem Senden abgeschlossen und lässt sich danach nicht mehr frei ändern. */
  draft: boolean;
  /** Zählt in Lexware bei jeder Änderung am Beleg hoch. */
  version: number;
  to: string[]; subject: string; text: string; attachments: string[];
  /** Lexware legt der E-Mail einen Link bei, unter dem der Kunde den Beleg online sieht. */
  customerLink: boolean;
  /** Die Tage, an denen Lexware den Beleg schon per E-Mail verschickt hat, auch ohne Belegritter. */
  sentOn: string[];
}

type Api = Pick<PublicApi, 'get'>;
interface Sales { voucherStatus: string; voucherNumber?: string; version: number; address?: { name?: string }; totalPrice?: { totalGrossAmount: number }; title?: string; relatedVouchers?: { voucherNumber?: string; voucherType: string }[] }
export const salesPaths = { invoice: 'invoices', quotation: 'quotations', orderConfirmation: 'order-confirmations', deliveryNote: 'delivery-notes', creditNote: 'credit-notes', dunning: 'dunnings', downPayment: 'down-payment-invoices' } as const;
export const mailNames = { invoice: 'Rechnung', quotation: 'Angebot', orderConfirmation: 'Auftragsbestätigung', deliveryNote: 'Lieferschein', creditNote: 'Gutschrift', dunning: 'Mahnung', downPayment: 'Abschlagsrechnung' } as const;
/** So heißen sie in der Belegliste von Lexware. */
export const kindOf: Record<string, SalesKind> = { invoice: 'invoice', quotation: 'quotation', orderconfirmation: 'orderConfirmation', deliverynote: 'deliveryNote', creditnote: 'creditNote', downpaymentinvoice: 'downPayment' };
/** Was sich verschicken lässt. Stornierte und abgelehnte Belege gehören nicht dazu. */
const sendable = ['draft', 'open', 'overdue', 'paid', 'paidoff', 'accepted'];
const finish = 'Abschließen & senden';
/** Eine Mahnung ist immer ein Entwurf. Lexware fragt dabei nicht nach, der Knopf im Fenster heißt trotzdem wie bei Entwürfen. */
const sendButton = (kind: MailOrder['kind'], draft: boolean) => (draft || kind === 'dunning' ? finish : 'Senden');
/** Ob Lexware den Beleg mit dem Verschicken abschließt. An einer Mahnung ändert sich dadurch nichts, was der Nutzer wissen müsste. */
const isDraft = (kind: MailOrder['kind'], { voucherStatus }: Sales) => kind !== 'dunning' && voucherStatus === 'draft';
const patienceMs = 60_000;
const envelope = (page: Page) => page.locator('.grld-icon-email').filter({ visible: true }).first();
const frame = 'iframe[src*="mail/send/voucherEmail/"]';

/** Öffnet den Beleg und liest, wann er schon verschickt wurde. Lexware führt dort jede E-Mail in einer eigenen Zeile auf. */
export async function openDocument(page: Page, { id, kind }: MailOrder): Promise<string[]> {
  // Zwischen zwei Belegen ändert sich nur der Teil hinter dem „#“, dann lüde der Browser nichts neu.
  await page.goto('about:blank');
  await openLexware(page, `/permalink/${salesPaths[kind]}/view/${encodeURIComponent(id)}`);
  await envelope(page).waitFor({ timeout: 30_000 }).catch(() => unknown('Briefsymbol am Beleg'));
  await page.getByText(/^erstellt am \d/i).first().waitFor({ timeout: 15_000 }).catch(() => unknown('Zeile „erstellt am“ am Beleg'));
  // „erstellt am“ und „versendet am“ zeichnet Lexware aus derselben Auskunft. Steht das eine da, steht auch das andere da.
  return (await page.getByText(/^(erneut )?versendet am \d/i).filter({ visible: true }).allInnerTexts()).map((t) => /[\d.]+/.exec(t)?.[0] ?? '');
}

/** Öffnet am Beleg das Fenster für die E-Mail. Bei einem Entwurf fragt Lexware vorher nach. Verschickt oder abgeschlossen ist damit noch nichts. */
async function openMail(page: Page, { id, kind }: MailOrder, draft: boolean): Promise<FrameLocator> {
  await envelope(page).click({ timeout: 10_000 });
  if (draft) {
    const go = page.getByRole('button', { name: finish, exact: true });
    await go.waitFor({ timeout: 15_000 }).catch(() => unknown(`Knopf „${finish}“`));
    if (await page.getByRole('checkbox').filter({ visible: true }).and(page.locator(':checked')).count() > 0) unknown('Häkchen „Als Entwurf senden“');
    await permitting(finish, () => go.click({ timeout: 10_000 }));
  }
  const mail = page.frameLocator(`iframe[src*="mail/send/voucherEmail/${id}"]`);
  await mail.getByRole('button', { name: sendButton(kind, draft), exact: true }).waitFor({ timeout: 30_000 }).catch(() => unknown('Fenster „E-Mail Versand“'));
  return mail;
}

type Shown = Pick<MailPreview, 'to' | 'subject' | 'text' | 'attachments' | 'customerLink'>;
async function readOnce(mail: FrameLocator): Promise<Shown> {
  const field = (name: string) => mail.getByRole('textbox', { name, exact: true }).inputValue({ timeout: 10_000 }).catch(() => unknown(`Feld „${name}“`));
  const [subject, message, greeting, signature] = [await field('Betreff'), await field('Nachricht'), await field('Grußformel'), await field('Signatur')];
  return {
    to: (await mail.getByRole('button').filter({ hasText: '@' }).allInnerTexts()).map((t) => t.trim()),
    subject: subject.trim(), text: [message, greeting, signature].map((t) => t.trim()).filter(Boolean).join('\n\n'),
    attachments: (await mail.getByRole('listitem').allInnerTexts()).map((t) => t.trim()).filter(Boolean),
    customerLink: await mail.getByRole('switch', { name: 'add', exact: true }).and(mail.locator(':checked')).count() > 0,
  };
}

/** Lexware füllt seine Fenster nach und nach. Es gilt erst, wenn zweimal hintereinander dasselbe dasteht. */
export async function steady<T>(read: () => Promise<T>, complete: (shown: T) => boolean): Promise<T | undefined> {
  for (let i = 0, before = ''; i < 20; i++, await sleep(500)) {
    const shown = await read(), now = JSON.stringify(shown);
    if (now === before && complete(shown)) return shown;
    before = now;
  }
  return undefined;
}

const readMail = async (mail: FrameLocator): Promise<Shown> => await steady(() => readOnce(mail), ({ subject, attachments }) => subject !== '' && attachments.length > 0) ?? unknown('Betreff und Anhang der E-Mail');

async function cancel(page: Page, mail: FrameLocator): Promise<void> {
  await mail.getByRole('button', { name: 'Abbrechen', exact: true }).click({ timeout: 10_000 });
  await page.locator(frame).waitFor({ state: 'detached', timeout: 10_000 }).catch(() => unknown('Fenster „E-Mail Versand“ schließt nicht'));
}

async function readSales(api: Api, { id, kind }: MailOrder): Promise<Sales> {
  const sales = await api.get<Sales>(`/${salesPaths[kind]}/${id}`);
  if (!sendable.includes(sales.voucherStatus)) throw new Error(`Das verschicke ich nicht: ${mailNames[kind]} ${sales.voucherNumber ?? ''} ist in Lexware storniert oder abgelehnt.`);
  // Bei diesen beiden sperrt Lexware das Briefsymbol, solange sie Entwürfe sind.
  if ((kind === 'orderConfirmation' || kind === 'deliveryNote') && sales.voucherStatus === 'draft') throw new Error(`Das ist noch ein Entwurf, und Lexware verschickt ${kind === 'deliveryNote' ? 'einen Lieferschein' : 'eine Auftragsbestätigung'} erst, wenn der Beleg fertig ist. Sag zuerst: Stell ${kind === 'deliveryNote' ? 'den Lieferschein' : 'die Auftragsbestätigung'} an ${sales.address?.name ?? 'den Kunden'} fertig.`);
  return sales;
}

/** Zeigt, was Lexware verschicken würde, und schließt das Fenster wieder. */
export async function previewMail(page: Page, api: Api, order: MailOrder): Promise<MailPreview> {
  const sales = await readSales(api, order), { version, address, totalPrice } = sales, voucherNumber = sales.voucherNumber ?? sales.relatedVouchers?.find((v) => v.voucherType === 'invoice')?.voucherNumber ?? '', draft = isDraft(order.kind, sales);
  const sentOn = await openDocument(page, order);
  const mail = await openMail(page, order, draft);
  const shown = await readMail(mail);
  await cancel(page, mail);
  return { id: order.id, kind: order.kind, number: voucherNumber, customer: address?.name ?? '', grossCents: Math.round((totalPrice?.totalGrossAmount ?? 0) * 100), draft, version, sentOn, ...shown };
}

/** Was der Nutzer wissen muss, bevor er dasselbe noch einmal verschickt. Verboten ist es nicht, denn E-Mails gehen auch verloren. */
export function mailedBefore(logbook: Logbook, { id, sentOn }: Pick<MailPreview, 'id' | 'sentOn'>): string | undefined {
  const last = logbook.mails().filter((e) => e.mail.id === id).at(-1);
  if (last && (last.outcome ?? 'unclear') === 'unclear') return `Am ${german(dayOf(last.at))} wollte ich das schon verschicken und weiß nicht, ob es ankam.`;
  return sentOn.length > 0 ? `Lexware hat das schon einmal verschickt, zuletzt am ${sentOn.at(-1)}.` : undefined;
}

/** Verschickt genau das, was der Nutzer gesehen hat. Steht im Fenster inzwischen etwas anderes, geht nichts hinaus. */
export async function sendMail(page: Page, api: Api, logbook: Logbook, preview: MailPreview, trigger: Trigger & { kind: 'user' }, waitMs = patienceMs): Promise<Assigned> {
  const { id, kind, draft, version, number, customer, grossCents, to, subject, text, attachments, customerLink, sentOn } = preview;
  const changed = () => { throw new Error('Nicht verschickt: In Lexware steht inzwischen etwas anderes, als ich dir gezeigt habe. Sag es mir bitte noch einmal, dann zeige ich dir den neuen Stand.'); };
  if (to.length === 0) throw new Error('Nicht verschickt: In der E-Mail steht kein Empfänger.');
  const now = await readSales(api, preview);
  if (now.version !== version || isDraft(kind, now) !== draft) changed();
  if ((await openDocument(page, preview)).length !== sentOn.length) changed();
  const mail = await openMail(page, preview, draft);
  if (JSON.stringify(await readMail(mail)) !== JSON.stringify({ to, subject, text, attachments, customerLink })) { await cancel(page, mail); changed(); }

  const words = sendButton(kind, draft), button = mail.getByRole('button', { name: words, exact: true });
  const entry = logbook.intend({ mail: { id, kind, to, subject, text, before: sentOn.length }, subject: `${customer}, ${mailNames[kind]} ${number}${grossCents > 0 ? `, ${euro(grossCents)}` : ''}`, trigger, reason: 'Von dir bestätigt.' });
  let result: Assigned;
  try {
    await permitting(words, () => button.click({ timeout: 10_000 }));
    // Ob das Fenster schließt, sagt noch nichts. Es zählt nur, ob am Beleg eine E-Mail mehr steht.
    await page.locator(frame).waitFor({ state: 'detached', timeout: waitMs }).catch(() => {});
    result = await lookAgain(waitMs, 'Am Beleg führt Lexware die E-Mail bisher nicht auf.', async () => ({ outcome: (await openDocument(page, preview)).length > sentOn.length ? 'done' : 'failed', detail: '' }));
  } catch (error) {
    // Auch nach einem Fehler kann die E-Mail unterwegs sein. Nur ein Klick, der nie stattfand, ist sicher gescheitert.
    result = error instanceof NeverPressed ? { outcome: 'failed', detail: explain(error) } : { outcome: 'unclear', detail: explain(error) };
  }
  return logbook.finish(entry, result);
}
