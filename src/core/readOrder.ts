import { balanceIn } from './balance.ts';
import { cashIn } from './cash.ts';
import { carryIn } from './carryForward.ts';
import { amountsIn, binderKind, cancelReason, dayIn, lookIn, noteOf, type CommandName, type Wish } from './commands.ts';
import { contactFactsIn } from './contactFacts.ts';
import { saysDoubled, wantsBack } from './doubled.ts';
import { wantsContactBack } from './doubledContacts.ts';
import { downPaymentIn } from './downPayment.ts';
import { siteIn } from './imprint.ts';
import { likeLastIn } from './likeLast.ts';
import { given, type Order, type Which } from './orders.ts';
import { feeTaxIn, longestSentence, providerIn } from './payout.ts';
import { daysIn, namesTime, periodIn } from './period.ts';
import { reminderIn } from './reminder.ts';
import { seriesIn } from './series.ts';
import { standingIn } from './standing.ts';
import { cashMove } from './transit.ts';
import { addFacts, notThisTrip, type Missing, type TripFacts } from './trip.ts';
import { togetherAs } from './withoutReceipt.ts';

/** Was der Nutzer vorher zu derselben Sache gesagt hat. */
export interface Earlier { today: string; payout: string[]; balance: string; trip?: { facts: TripFacts; asked?: Missing } | undefined }

/** Welche Belege an Kunden der Satz meint. */
function salesIn(text: string): { types: string[]; what: string } {
  const has = (words: string) => new RegExp(words, 'i').test(text), quote = has('angebot'), bill = has('rechnung');
  if (has('lieferschein')) return { types: ['deliverynote'], what: 'keinen Lieferschein' };
  if (has('auftragsbestätigung')) return { types: ['orderconfirmation'], what: 'keine Auftragsbestätigung' };
  if (has('gutschrift|korrektur')) return { types: ['creditnote'], what: 'keine Gutschrift' };
  if (has('abschlag')) return { types: ['downpaymentinvoice'], what: 'keine Abschlagsrechnung' };
  return { types: quote === bill ? ['invoice', 'quotation'] : [quote ? 'quotation' : 'invoice'], what: quote && !bill ? 'kein Angebot' : 'keine Rechnung' };
}

const asked = <T extends object>(wish: T | string) => (typeof wish === 'string' ? { unclear: wish } : wish);

/**
 * Liest aus einem Satz, was ein Kommando braucht. Nur für den Betrieb ohne Assistenten: Dessen Werkzeuge liefern die Felder schon fertig.
 * Zahlen, Tage und Beträge liest der Code, denn ein kleines Modell verwechselt sie.
 */
export function readOrder(text: string, { command, name, category }: Wish & { command: CommandName }, earlier: Earlier): Order | { unclear: string } {
  const { today } = earlier, period = periodIn(text, today), days = daysIn(text, today), { number, newest } = lookIn(text), day = dayIn(text), cents = amountsIn(text);
  // Ohne Zeitangabe ist der letzte Monat gemeint. Eine, die er nicht versteht, darf er nicht stillschweigend dafür halten.
  if (!period && ['readMonth', 'exportMonth', 'prepareVat', 'fetchBwa', 'checkBalance'].includes(command) && namesTime(text)) return { unclear: 'Welchen Zeitraum meinst du genau? Sag es mir bitte noch einmal mit Monat und Jahr, etwa: November 2026.' };
  const has = (words: string) => new RegExp(`(?<!\\p{L})(?:${words})`, 'iu').test(text), yes = (is: boolean) => (is ? true as const : undefined);
  const said = text, one = given({ name }), time = given({ period });
  const which: Which = given({ name, numberIn: text, day, cents });
  /** Unter den eigenen Belegen an Kunden gilt eine genannte Nummer streng. */
  const own: Which = given({ name, number, newest: yes(newest) });
  const contact = { facts: contactFactsIn(text), ...given({ site: siteIn(text) }) };
  switch (command) {
    case 'help': case 'status': case 'openQuestions': case 'fetchFromBank': case 'readTransactions': case 'searchMail': case 'searchAmazon': case 'checkBooks': case 'previewReceipts': case 'suggestRules':
    case 'uploadReceipts': case 'bookReceipts': case 'linkTransactions': case 'reviewBookings': return { command, said };
    case 'show': {
      const look = lookIn(text);
      // „Beleg“ oder „Umsatz“ hält das Modell manchmal für einen Namen.
      const meant = [name, category].find((n) => n && !/^(?:belege?|rechnung(?:en)?|umsatz|umsätze|zahlung(?:en)?|quittung(?:en)?|angebote?|abbuchung(?:en)?|entw[uü]rfe?)$/i.test(n));
      return { command, said, kind: look.kind, cents, ...time, ...given({ name: meant, number: look.number, day, newest: yes(newest), types: look.types, drafts: look.drafts }) };
    }
    case 'openInvoices': case 'prepareTransfers': case 'notes': return { command, said, ...one };
    case 'readMonth': case 'exportMonth': case 'prepareVat': case 'fetchBwa': return { command, said, ...time };
    case 'collectBinder': return { command, said, ...time, ...given({ name, category }), kind: binderKind(text, given({ name, category })) };
    case 'recallWork': return { command, said, ...given({ days }), alone: has('(?:allein\\p{L}*|selbst\\p{L}*|eigenmächtig|automatisch|ohne (?:mich|zu fragen))(?!\\p{L})') };
    case 'splitPrivate': case 'release': case 'paidPrivately': case 'complain': case 'explainBooking': return { command, said, ...which };
    case 'hideTransaction': return { command, said, ...which, ...given({ back: yes(wantsBack(text)), doubled: yes(saysDoubled(text)), private: yes(has('privat')) }) };
    case 'addContact': {
      const customer = has('kund'), vendor = has('lieferant'), salutation = /(?<!\p{L})(Herr|Frau)n?\s/u.exec(text)?.[1];
      return { command, said, ...contact, ...given({ name: name?.replace(/^(?:Herrn?|Frau)\s+/, ''), role: customer === vendor ? undefined : customer ? 'customer' as const : 'vendor' as const, person: salutation || has('privatperson|privatkund|person') ? given({ salutation }) : undefined }) };
    }
    case 'editContact': return { command, said, ...which, ...contact };
    case 'archiveContact': return { command, said, ...which, ...given({ back: yes(wantsContactBack(text)), doubled: yes(/doppelt/iu.test(text)) }) };
    case 'rebook': return { command, said, ...which, to: text, ...given({ category }) };
    case 'fixRule': return { command, said, ...given({ name, category }), to: text };
    case 'bookTogether': return { command, said, ...given({ name, as: togetherAs(text), days }) };
    case 'bookTransit': {
      const { cash, withdrawn, direction } = cashMove(text);
      return { command, said, cents, ...given({ day, private: yes(has('privat')), withdrawn: yes(withdrawn), cash: cash ? given({ direction }) : undefined }) };
    }
    case 'bookPayout': {
      const all = earlier.payout, short = all.filter((s) => s.length <= longestSentence).join(' ');
      return { command, said, told: all, ...given({ day: dayIn(short), provider: providerIn(all.join(' ')), tax: feeTaxIn(all) }) };
    }
    case 'bookTrip': return { command, said, facts: addFacts(earlier.trip?.facts ?? {}, text, today, earlier.trip?.asked), ...given({ no: notThisTrip(text) }) };
    case 'cashEntry': return { command, said, ...which, move: cashIn(text) ?? 'paid', ...given({ on: days && days.from === days.to ? days.from : undefined }) };
    case 'checkBalance': {
      const all = `${earlier.balance} ${text}`.trim(), now = today.slice(0, 7);
      // Beträge wie „3.412,50“ sind kein Tag.
      const month = periodIn(all.replace(/[\d.]+,\d\d/g, ' '), today)?.to ?? (/(?<!\p{L})(?:heute|jetzt|gerade|aktuell\p{L}*|momentan)(?!\p{L})/iu.test(all) ? now : undefined);
      // Was er zuletzt sagt, geht vor: „Kasse 21 €“ nach der Frage nach beidem meint nur die Kasse.
      return { command, said, ...given({ month, actualCents: balanceIn(text) }), where: [text, all], keep: all };
    }
    case 'settleReturn': return { command, said, ...which, why: text };
    case 'draftStanding': return { command, said, wish: asked(standingIn(text, today, name, category)) };
    case 'newRule': return { command, said, text };
    case 'draftSales': return { command, said, text };
    case 'remember': return { command, said, text: noteOf(text) };
    case 'changeDraft': return { command, said, ...own, text };
    case 'cancelInvoice': return { command, said, ...own, reason: cancelReason(text) };
    case 'creditInvoice': return { command, said, ...own, cents };
    case 'sendDocument': return { command, said, ...(has('mahnung|\\p{L}*erinnerung') ? { ...which, letter: true as const } : own), ...salesIn(text) };
    // „Stell den Entwurf fertig“ nennt keine Art, dann kommen alle in Frage.
    case 'finishDraft': return { command, said, ...own, types: /rechnung|angebot|lieferschein|auftragsbestätigung|gutschrift/i.test(text) ? salesIn(text).types : [] };
    case 'draftLikeLast': {
      const { kind, customer: heard, isNew, like, changes } = likeLastIn(text);
      return { command, said, kind, isNew, ...contact, ...given({ customer: heard ?? (name !== like ? name : undefined), like, changes }) };
    }
    case 'invoiceFromQuote': return { command, said, ...which, target: 'invoice', ...given({ from: carryIn(text).from }) };
    case 'furtherDocument': { const { from, to } = carryIn(text); return { command, said, ...which, target: to === 'orderconfirmation' ? to : 'deliverynote', ...given({ from }) }; }
    case 'downPayment': return { command, said, ...which, wish: downPaymentIn(text) };
    case 'closingInvoice': return { command, said, ...which };
    case 'seriesInvoice': return { command, said, ...own, wish: asked(seriesIn(text, today)) };
    case 'remind': return { command, said, ...which, wish: reminderIn(text, today) };
    default: return command satisfies never;
  }
}
