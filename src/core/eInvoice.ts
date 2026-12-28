import type { Position, Receipt } from './decide.ts';
import { containsName } from './rules.ts';
import { all, parseXml, textAt, type Element } from './xml.ts';

export type InvoiceData = Pick<Receipt, 'kind' | 'supplier' | 'number' | 'date' | 'grossCents' | 'foreign' | 'ibans' | 'positions' | 'foreignNames' | 'taxOnMe'> & { doubts: string[] };

const root = /<(?:([\w.-]+):)?(CrossIndustryInvoice|Invoice|CreditNote)\s[^<>]*?urn:(?:un:unece:uncefact:data:standard:CrossIndustryInvoice:|oasis:names:specification:ubl:schema:xsd:)/;

/** Arten von Gutschriften in der Codeliste UNTDID 1001. */
const creditCodes = new Set(['81', '83', '261', '262', '296', '308', '381', '396', '420', '458', '532']);

/** Trennt die Rechnungsdaten einer E-Rechnung vom übrigen Text des Belegs. */
export function splitInvoices(text: string): { rest: string; invoices: string[] } {
  const invoices: string[] = [];
  const rest: string[] = [];
  const next = new RegExp(root, 'g');
  let at = 0;
  for (let m = next.exec(text); m; m = next.exec(text)) {
    const close = `</${m[1] ? `${m[1]}:` : ''}${m[2]}>`;
    const end = text.indexOf(close, m.index);
    // Ohne Ende sind die Daten abgeschnitten. Als beschädigt führen sie zur Rückfrage.
    const until = end < 0 ? text.length : end + close.length;
    invoices.push(text.slice(m.index, until));
    rest.push(text.slice(at, m.index));
    at = next.lastIndex = until;
  }
  return { rest: [...rest, text.slice(at)].join('\n'), invoices };
}

/** Liest eine E-Rechnung nach EN 16931 in einer ihrer beiden Schreibweisen, UN/CEFACT CII (ZUGFeRD, XRechnung) oder OASIS UBL (XRechnung). */
export function readInvoice(xml: string, ownName?: string): InvoiceData {
  const doc = parseXml(xml);
  return doc.name === 'CrossIndustryInvoice' ? readCii(doc, ownName) : readUbl(doc, ownName);
}

interface Raw {
  creditNote: boolean; number?: string | undefined; date?: string | undefined; currency?: string | undefined; gross?: string | undefined; due?: string | undefined;
  seller: (string | undefined)[]; buyer: (string | undefined)[]; ibans: string[]; lines: Line[];
}
/** `negative` bei Nachlässen auf die ganze Rechnung. `kind` ist die Steuerkategorie nach EN 16931. */
interface Line { text: string | undefined; net: string | undefined; tax: string | undefined; kind?: string | undefined; negative?: boolean }
/** „VAT Reverse Charge“: Der Empfänger schuldet die Umsatzsteuer. */
const reverseCharge = 'AE';

function readCii(doc: Element, ownName?: string): InvoiceData {
  const trade = all(doc, 'SupplyChainTradeTransaction')[0];
  const agreement = all(trade, 'ApplicableHeaderTradeAgreement')[0];
  const settlement = all(trade, 'ApplicableHeaderTradeSettlement')[0];
  const total = all(settlement, 'SpecifiedTradeSettlementHeaderMonetarySummation')[0];
  const day = textAt(doc, 'ExchangedDocument/IssueDateTime/DateTimeString');
  const names = (party: string) => ['Name', 'SpecifiedLegalOrganization/TradingBusinessName', 'DefinedTradeContact/PersonName'].map((path) => textAt(agreement, `${party}/${path}`));
  return finish({
    creditNote: creditCodes.has(textAt(doc, 'ExchangedDocument/TypeCode') ?? ''), number: textAt(doc, 'ExchangedDocument/ID'), date: day?.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3'),
    currency: textAt(settlement, 'InvoiceCurrencyCode'), gross: textAt(total, 'GrandTotalAmount'), due: textAt(total, 'DuePayableAmount'),
    seller: names('SellerTradeParty').slice(0, 2), buyer: names('BuyerTradeParty'),
    ibans: all(settlement, 'SpecifiedTradeSettlementPaymentMeans/PayeePartyCreditorFinancialAccount/IBANID').map((e) => e.text),
    lines: [
      ...all(trade, 'IncludedSupplyChainTradeLineItem').map((l) => ({
        text: textAt(l, 'SpecifiedTradeProduct/Name'), net: textAt(l, 'SpecifiedLineTradeSettlement/SpecifiedTradeSettlementLineMonetarySummation/LineTotalAmount'),
        tax: textAt(l, 'SpecifiedLineTradeSettlement/ApplicableTradeTax/RateApplicablePercent'), kind: textAt(l, 'SpecifiedLineTradeSettlement/ApplicableTradeTax/CategoryCode'),
      })),
      ...all(settlement, 'SpecifiedTradeAllowanceCharge').map((a) => {
        const negative = textAt(a, 'ChargeIndicator/Indicator') !== 'true';
        return { text: textAt(a, 'Reason') ?? (negative ? 'Nachlass' : 'Zuschlag'), net: textAt(a, 'ActualAmount'), tax: textAt(a, 'CategoryTradeTax/RateApplicablePercent'), negative };
      }),
      ...all(settlement, 'SpecifiedLogisticsServiceCharge').map((c) => ({ text: textAt(c, 'Description') ?? 'Versand', net: textAt(c, 'AppliedAmount'), tax: textAt(c, 'AppliedTradeTax/RateApplicablePercent') })),
    ],
  }, ownName);
}

function readUbl(doc: Element, ownName?: string): InvoiceData {
  const names = (party: string) => ['PartyLegalEntity/RegistrationName', 'PartyName/Name', 'Contact/Name'].map((path) => textAt(doc, `${party}/Party/${path}`));
  return finish({
    creditNote: doc.name === 'CreditNote' || creditCodes.has(textAt(doc, 'InvoiceTypeCode') ?? ''), number: textAt(doc, 'ID'), date: textAt(doc, 'IssueDate'),
    currency: textAt(doc, 'DocumentCurrencyCode'), gross: textAt(doc, 'LegalMonetaryTotal/TaxInclusiveAmount'), due: textAt(doc, 'LegalMonetaryTotal/PayableAmount'),
    seller: names('AccountingSupplierParty').slice(0, 2), buyer: names('AccountingCustomerParty'),
    ibans: all(doc, 'PaymentMeans/PayeeFinancialAccount/ID').map((e) => e.text),
    lines: [
      ...[...all(doc, 'InvoiceLine'), ...all(doc, 'CreditNoteLine')].map((l) => ({ text: textAt(l, 'Item/Name'), net: textAt(l, 'LineExtensionAmount'), tax: textAt(l, 'Item/ClassifiedTaxCategory/Percent'), kind: textAt(l, 'Item/ClassifiedTaxCategory/ID') })),
      ...all(doc, 'AllowanceCharge').map((a) => {
        const negative = textAt(a, 'ChargeIndicator') !== 'true';
        return { text: textAt(a, 'AllowanceChargeReason') ?? (negative ? 'Nachlass' : 'Zuschlag'), net: textAt(a, 'Amount'), tax: textAt(a, 'TaxCategory/Percent'), negative };
      }),
    ],
  }, ownName);
}

/** Beträge stehen mit Punkt und ohne Tausenderzeichen da. Mehr als zwei Stellen gibt es nur als angehängte Nullen. */
function toCents(amount: string | undefined): number | undefined {
  const m = /^([-+]?)(\d{1,12})(?:\.(\d{1,2})0*)?$/.exec(amount ?? '');
  if (!m) return undefined;
  const cents = Number(m[2]) * 100 + Number((m[3] ?? '').padEnd(2, '0'));
  return m[1] === '-' && cents !== 0 ? -cents : cents;
}

function finish(raw: Raw, ownName: string | undefined): InvoiceData {
  const doubts: string[] = [];
  const total = toCents(raw.gross);
  const due = toCents(raw.due);
  // Eine Rechnungskorrektur kommt auch als Rechnung mit negativer Summe.
  const kind = raw.creditNote || (total ?? 0) < 0 ? 'creditNote' : 'invoice';
  const sign = raw.creditNote && (total ?? 0) > 0 ? -1 : 1;
  const signed = (cents: number) => (cents === 0 ? 0 : cents * sign);

  const positions: Position[] = [];
  for (const { text, net, tax, negative } of raw.lines) {
    const cents = toCents(net);
    const taxPercent = Number(tax ?? 0);
    if (!text || cents === undefined || !Number.isFinite(taxPercent)) { doubts.push('Eine Position der E-Rechnung ist unvollständig.'); continue; }
    positions.push({ text, netCents: signed(negative ? -cents : cents), taxPercent });
  }

  // Schon bezahlt ist in Ordnung. Ist nur ein Teil offen, steckt meist eine Abschlagsrechnung dahinter, die schon gebucht ist.
  if (total !== undefined && due !== undefined && due !== 0 && due !== total) doubts.push('Auf der E-Rechnung ist schon ein Teil angerechnet, etwa ein Abschlag.');

  const isOwn = (name: string | undefined) => Boolean(name && ownName && containsName(name, ownName));
  const supplier = raw.seller.some(isOwn) ? undefined : raw.seller.find(Boolean);
  const buyer = raw.buyer.find(Boolean);
  const euro = raw.currency === 'EUR';
  if (!raw.currency) doubts.push('Die E-Rechnung nennt keine Währung.');
  if (!buyer) doubts.push('In den Daten der E-Rechnung fehlt der Name des Empfängers. Lexware hält sie dann für fehlerhaft und setzt vorerst keine Vorsteuer an. Ich kann sie beim Lieferanten reklamieren.');
  return {
    kind, positions, doubts, ...(raw.lines.some((l) => l.kind === reverseCharge) ? { taxOnMe: true as const } : {}), ibans: [...new Set(raw.ibans.map((i) => i.replace(/\s+/g, '').toUpperCase()).filter(Boolean))],
    ...(supplier ? { supplier } : {}), ...(raw.number ? { number: raw.number } : {}), ...(raw.date && isDay(raw.date) ? { date: raw.date } : {}),
    ...(total !== undefined && euro ? { grossCents: signed(total) } : {}), ...(total !== undefined && raw.currency && !euro ? { foreign: { currency: raw.currency, cents: Math.abs(total) } } : {}),
    ...(ownName && buyer && !raw.buyer.some(isOwn) ? { foreignNames: [buyer] } : {}),
  };
}

const isDay = (iso: string) => /^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(Date.parse(iso)) && new Date(iso).toISOString().startsWith(iso);
