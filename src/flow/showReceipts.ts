import { german } from '../core/day.ts';
import { groupIban } from '../core/rules.ts';
import { euro, owesTax, type Decision, type Receipt } from '../core/decide.ts';
import type { AnyEntry, VoucherState } from '../storage/logbook.ts';
import type { Result } from './processReceipts.ts';

export const subject = (r: Receipt) => [r.supplier ?? 'Unbekannter Lieferant', r.date && german(r.date), r.grossCents === undefined ? 'Betrag unbekannt' : euro(r.grossCents)].filter(Boolean).join(', ');

export const sharesText = (shares: { category: string; grossCents: number; taxPercent: number }[]) => shares.map((s) => `${s.category} ${euro(s.grossCents)} (${owesTax(s.category) ? `${s.taxPercent} % schuldest du selbst` : `${s.taxPercent} %`})`).join(' + ');

export const proposal = ({ shares, contact }: Decision) => shares.length === 0 ? 'Kein Vorschlag.'
  : `${sharesText(shares)}${contact ? `, unter „${contact}“` : ''}`;

export function showResult(result: Result): string {
  const { receipt, decision } = result;
  const doubts = decision.questions.map((q) => `\n    ${q.message}`).join('');
  const head = (what: string) => `${subject(receipt)}\n  ${what}`;
  if (result.did === 'booked') {
    const { outcome, detail } = result.booking;
    return head(outcome === 'done' ? `Gebucht: ${proposal(decision)}` : `${outcome === 'failed' ? 'Nicht gebucht' : 'Unklar, ob gebucht'}: ${detail}`);
  }
  if (result.did === 'left') return head('Darum kümmerst du dich selbst.');
  if (result.did === 'asked') return head(`Rückfrage:${doubts}`);
  return head(decision.action === 'book' ? `Würde buchen: ${proposal(decision)}` : `Würde fragen:${doubts}`);
}

/** `told`: für den Assistenten, ohne Anlass und Gäste, Verwendungszweck und Mailadresse. */
export function showChange(e: AnyEntry, told = false): string {
  const items = (s: VoucherState) => s.items.map((i) => `${i.category} ${euro(i.grossCents)}`).join(' + ') || 'ohne Kategorie';
  if ('sha256' in e) return 'hochgeladen';
  if ('month' in e) return 'exportiert';
  if ('bankAccounts' in e) return 'neue Umsätze bei der Bank abgerufen';
  if ('salesKind' in e) return `${{ invoice: 'Rechnung', quotation: 'Angebot', orderConfirmation: 'Auftragsbestätigung', deliveryNote: 'Lieferschein', creditNote: 'Gutschrift', downPayment: 'Abschlagsrechnung', closing: 'Schlussrechnung', series: 'Serienrechnung' }[e.salesKind]}${e.salesKind === 'orderConfirmation' || e.salesKind === 'deliveryNote' ? '' : ` als ${e.salesKind === 'series' ? 'Vorlage' : 'Entwurf'}`}`;
  if ('trip' in e) return `${e.trip.route}, Kosten der Fahrt${e.trip.deposit ? ' und Privateinlage' : ''}`;
  if ('taxBill' in e) return `${e.taxBill.name}, Vorauszahlung mit Bescheid, Beleg ${e.taxBill.number}`;
  if ('own' in e && e.own.meals) return `Verpflegungspauschale ${e.own.number} gebucht: ${e.own.what}`;
  if ('own' in e) return `Eigenbeleg ${e.own.number} gebucht: ${e.own.what}, ${e.own.category}`;
  if ('takings' in e) return e.takings.vouchers.map((v) => (v.wasCents === undefined ? `Einnahmenbeleg ${v.number} über ${euro(v.cents)} angelegt` : `Einnahmenbeleg ${v.number} von ${euro(v.wasCents)} auf ${euro(v.cents)} berichtigt`)).join(', ');
  if ('cancelled' in e) return `storniert${e.cancelled.note ? `, Grund: ${e.cancelled.note}` : ''}`;
  if ('invoiceId' in e) return `${e.title ?? 'Zahlungserinnerung'} als Entwurf${e.feeCents ? `, dazu ${euro(e.feeCents)} Mahngebühr` : ''}`;
  if ('standing' in e) return `Dauerbeleg als Entwurf angelegt, ${e.standing.account}, Steuer: ${e.standing.tax ?? 'wie vorgegeben'}`;
  if ('preparedFor' in e) return `Überweisung über ${euro(e.transfer.cents)} vorbereitet, IBAN ${groupIban(e.transfer.iban)}${told ? '' : `, Zweck „${e.transfer.purpose}“`}`;
  if ('mail' in e) return told ? 'per E-Mail verschickt' : `per E-Mail an ${e.mail.to.join(', ')}, Betreff „${e.mail.subject}“`;
  if ('released' in e) return `${e.was.join(' + ')} → Zuordnung gelöst`;
  if ('deleted' in e) return e.deleted.kind === 'receipt' ? `Doppelten Beleg gelöscht. ${e.deleted.lines.join('; ')}` : `Entwurf gelöscht: ${e.deleted.lines.join('; ') || 'ohne Positionen'}`;
  if ('cashCancelled' in e) return `Kasseneintrag storniert: ${[e.cashCancelled.name, e.cashCancelled.purpose].filter(Boolean).join(', ')}. Grund: ${e.cashCancelled.why}`;
  if ('seriesChange' in e) return e.seriesChange.next ? `Serie läuft weiter ab ${german(e.seriesChange.next)}` : 'Serie angehalten';
  if ('marked' in e) return `als ${e.marked.as === 'accepted' ? 'angenommen' : 'abgelehnt'} eingetragen`;
  if ('finished' in e) return 'Entwurf abgeschlossen, nicht verschickt';
  if ('draftChange' in e) return `Entwurf geändert: ${e.draftChange.changes.join('; ')}. Summe ${euro(e.draftChange.beforeCents)} → ${euro(e.draftChange.grossCents)}`;
  if ('contactEdit' in e) return `${e.contactEdit.id ? 'Kontakt geändert' : 'Kontakt angelegt'}: ${e.contactEdit.changes.join('; ')}`;
  if ('archiving' in e) return e.back ? 'Kontakt aus dem Archiv zurückgeholt' : 'Kontakt archiviert';
  if ('hidden' in e) return e.back ? 'ausgeblendet → wieder eingeblendet' : 'ausgeblendet';
  if ('transaction' in e) return `ohne Beleg → ${e.category}`;
  return 'place' in e ? e.lines.map((l) => `${german(l.date)}  ${[l.name, l.purpose].filter(Boolean).join(', ')}  ${euro(l.cents)}`).join('\n  ') : e.before.status === 'paid' && e.after.status === 'open' ? 'bezahlt → offen, Zahlung zurückgenommen' : e.after.status === 'paid' && e.before.status !== 'paid' ? 'offen → bezahlt' : e.after.openCents !== undefined ? `Teilzahlung, offen ${euro(e.before.openCents ?? 0)} → ${euro(e.after.openCents)}` : `${items(e.before)} → ${items(e.after)}${!told && e.after.remark && e.after.remark !== e.before.remark ? `, dazu „${e.after.remark}“` : ''}`;
}

export function showEntry(e: AnyEntry): string {
  const who = e.trigger.kind === 'user' ? `von dir bestätigt (${e.trigger.device === 'desktop' ? 'Rechner' : 'Handy'})` : e.trigger.kind === 'match' ? 'zugeordnet, weil alles eindeutig passte' : `selbstständig nach ${e.trigger.rules.map((r) => `„${r.text}“`).join(' und ')}`;
  const drafted = 'invoiceId' in e || 'salesKind' in e || 'preparedFor' in e;
  const outcome = { done: 'finished' in e || 'marked' in e || 'seriesChange' in e || 'draftChange' in e || 'contactEdit' in e ? 'gespeichert und nachgesehen' : 'cancelled' in e || 'cashCancelled' in e ? 'storniert und nachgesehen' : 'deleted' in e ? 'gelöscht und nachgesehen' : 'mail' in e ? 'verschickt' : 'bankAccounts' in e ? 'abgerufen' : 'month' in e ? 'heruntergeladen' : drafted ? 'angelegt' : 'sha256' in e ? 'angekommen' : 'gebucht und nachgesehen', failed: 'cancelled' in e ? 'nicht storniert' : 'deleted' in e ? 'nicht gelöscht' : 'mail' in e ? 'nicht verschickt' : 'bankAccounts' in e ? 'nicht abgerufen' : 'month' in e ? 'nicht heruntergeladen' : drafted ? 'nicht angelegt' : 'sha256' in e ? 'nicht angekommen' : 'nicht gebucht', unclear: 'Ergebnis unklar' }[e.outcome ?? 'unclear'];
  const why = 'after' in e && (e.after.status === 'paid' || e.before.status === 'paid' || e.after.openCents !== undefined) ? `${e.reason}\n  ` : '';
  const at = new Date(e.at).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short' });
  return `${at}  ${e.subject}\n  ${why}${showChange(e)}\n  ${outcome}, ${who}${e.detail ? `\n  ${e.detail}` : ''}`;
}
