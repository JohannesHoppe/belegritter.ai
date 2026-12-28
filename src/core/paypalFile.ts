import type { BankLine } from './bankFile.ts';
import { german } from './day.ts';
import { euro } from './decide.ts';

/** Was aus einem PayPal-Export wird. `otherCurrency` zählt Bewegungen auf Guthaben in fremder Währung, die Lexware nicht führen kann. */
export interface PaypalFile { lines: BankLine[]; otherCurrency: number }

const columns = ['Datum', 'Uhrzeit', 'Währung', 'Brutto', 'Netto', 'Guthaben', 'Transaktionscode', 'Name'] as const;
/** So heißen Spalten je nach Auswahl beim Herunterladen. */
const kindColumns = ['Beschreibung', 'Typ'], feeColumns = ['Entgelt', 'Gebühr'];

/** Zeilen einer CSV-Datei. In Anführungszeichen dürfen Trennzeichen und Umbrüche stehen. */
function cells(text: string): string[][] {
  const rows: string[][] = [[]];
  let cell = '', quoted = false;
  const end = () => { rows.at(-1)!.push(cell.trim()); cell = ''; };
  const body = text.replace(/^\ufeff/, '');
  for (let i = 0; i < body.length; i++) {
    const c = body[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (body[i + 1] === '"') { cell += c; i++; } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') end();
    else if (c === '\n') { end(); rows.push([]); } else cell += c;
  }
  end();
  const filled = rows.filter((r) => r.some(Boolean));
  if (quoted || filled.some((r) => r.length !== filled[0]!.length)) throw new Error('Die PayPal-Datei bricht mitten in einer Zeile ab. Lade sie bitte noch einmal herunter.');
  return filled;
}

export const isPaypalFile = (text: string): boolean => {
  const first = text.replace(/^\ufeff/, '').split('\n', 1)[0]!;
  return first.includes('Transaktionscode') && first.includes('Guthaben');
};

/** Eine Tabellenkalkulation schreibt beim Speichern Beträge und Tage um. */
const again = 'Lade den Bericht bitte bei PayPal neu herunter und nimm ihn so, wie er ankommt.';

function cents(text: string): number {
  const m = /^(-?)((?:\d{1,3}(?:\.\d{3})+|\d+)),(\d{2})$/.exec(text.replace(/\s/g, ''));
  if (!m) throw new Error(`„${text}“ in der PayPal-Datei ist kein Betrag, den ich lesen kann. ${again}`);
  const value = Number(m[2]!.replaceAll('.', '')) * 100 + Number(m[3]);
  return m[1] && value ? -value : value;
}

interface Row { at: string; date: string; kind: string; currency: string; gross: number; fee: number; net: number; balance: number; code: string; related: string; name: string; invoice: string }

/**
 * Macht aus dem PayPal-Export „Alle Transaktionen“ Umsätze für ein Konto in Lexware.
 * PayPal zieht seine Gebühr gleich vom Eingang ab. Auf der Rechnung steht aber der ganze Betrag, deshalb wird die Gebühr ein eigener Umsatz.
 */
export function parsePaypal(text: string): PaypalFile {
  const [head = [], ...body] = cells(text);
  const at = (names: readonly string[]) => head.findIndex((h) => names.includes(h));
  const missing = [...columns.map((c) => [c]), kindColumns, feeColumns].filter((names) => at(names) < 0).map((names) => names[0]);
  if (missing.length > 0) throw new Error(`In der PayPal-Datei fehlt: ${missing.join(', ')}. Lade den Bericht bitte auf Deutsch als CSV und mit diesen Spalten herunter.`);
  const rows = body.flatMap((r): Row[] => {
    const get = (...names: string[]) => r[at(names)] ?? '';
    // Vorgemerktes hat kein Geld bewegt.
    if (get('Auswirkung auf Guthaben') === 'Memo') return [];
    const day = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(get('Datum'));
    if (!day || !/^\d{2}:\d{2}:\d{2}$/.test(get('Uhrzeit'))) throw new Error(`„${get('Datum')} ${get('Uhrzeit')}“ in der PayPal-Datei ist kein Zeitpunkt, den ich lesen kann. ${again}`);
    const date = `${day[3]}-${day[2]}-${day[1]}`;
    const row = {
      date, at: `${date} ${get('Uhrzeit')}`, kind: get(...kindColumns), currency: get('Währung'), gross: cents(get('Brutto')), fee: cents(get(...feeColumns)), net: cents(get('Netto')), balance: cents(get('Guthaben')),
      code: get('Transaktionscode'), related: get('Zugehöriger Transaktionscode'), name: get('Name'), invoice: get('Rechnungsnummer'),
    };
    if (row.gross + row.fee !== row.net) throw new Error(`Bei der PayPal-Zahlung ${row.code} ergeben Brutto und Entgelt nicht den Nettobetrag. ${again}`);
    return [row];
  });
  const own = rows.filter((r) => r.currency === 'EUR').sort((a, b) => a.at.localeCompare(b.at));
  checkBalance(own);

  const byCode = new Map(rows.map((r) => [r.code, r]));
  const otherCurrency = rows.filter((r) => r.currency !== 'EUR' && r.name && !own.some((o) => o.related === r.code)).length;
  const lines = own.flatMap((row): BankLine[] => {
    const other = byCode.get(row.related);
    // Bei fremder Währung nennt nur die Zahlung selbst den Händler. Vom Guthaben in Euro geht die Umrechnung ab.
    const paid = !row.name && other && other.currency !== 'EUR' ? other : undefined;
    const exchanged = paid !== undefined && Math.sign(paid.net) === Math.sign(row.net);
    const source = exchanged ? paid : row;
    const invoice = source.name && source.invoice ? `Rechnung ${source.invoice}` : '';
    const purpose = [row.kind, ...(exchanged ? [`${(Math.abs(paid.net) / 100).toFixed(2).replace('.', ',')} ${paid.currency}`] : []), invoice, `Code ${row.code}`].filter(Boolean).join(', ');
    const line = (name: string, what: string, value: number) => (value === 0 ? [] : [{ date: row.date, name, purpose: what, cents: value }]);
    return [
      ...line(source.name || 'PayPal', purpose, row.gross),
      ...line('PayPal', `${row.fee < 0 ? 'PayPal-Gebühr' : 'Erstattung der PayPal-Gebühr'}${row.name ? ` zu ${row.name}` : ''}, Code ${row.code}`, row.fee),
    ];
  });
  return { lines, otherCurrency };
}

/**
 * Das Guthaben muss von Zeile zu Zeile aufgehen. Sonst fehlt eine Zahlung oder eine vorgemerkte steht mit darin, und das Konto in Lexware stimmte nicht mehr.
 * Bei gleicher Uhrzeit ist die Reihenfolge offen. Dann genügt, dass eine der Zeilen den Stand nach allen zusammen nennt.
 */
function checkBalance(rows: Row[]): void {
  let before: number[] | undefined;
  for (let i = 0; i < rows.length;) {
    const group = rows.filter((r) => r.at === rows[i]!.at);
    const shown = group.map((r) => r.balance), moved = group.reduce((s, r) => s + r.net, 0);
    const after = before?.map((b) => b + moved).filter((b) => shown.includes(b)) ?? shown;
    if (after.length === 0) {
      throw new Error(`Das Guthaben in der PayPal-Datei geht am ${german(group[0]!.date)} nicht auf: Nach ${euro(moved)} müssten es ${euro(before![0]! + moved)} sein, da steht aber ${euro(shown[0]!)}. `
        + 'Vermutlich stehen vorgemerkte Zahlungen mit in der Datei. Nimm beim Herunterladen bitte die Spalte „Auswirkung auf Guthaben“ dazu.');
    }
    before = after;
    i += group.length;
  }
}
