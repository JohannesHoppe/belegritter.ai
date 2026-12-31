import type { Pitfall } from './pitfalls.ts';

/** Länder, für die es die A1-Bescheinigung gibt: `place` steht im Satz, `names` in einer Anschrift, `vat` am Anfang der Umsatzsteuernummer. */
const countries: Record<string, { place: string; names: string; vat?: string }> = {
  AT: { place: 'in Österreich', names: 'Österreich|Austria', vat: String.raw`ATU\d{8}` },
  BE: { place: 'in Belgien', names: 'Belgien|Belgium|België|Belgique', vat: String.raw`BE[01]\d{9}` },
  BG: { place: 'in Bulgarien', names: 'Bulgarien|Bulgaria' },
  CH: { place: 'in der Schweiz', names: '(?<!Sächsische )(?<!Fränkische )(?<!Holsteinische )Schweiz|Switzerland|Suisse|Svizzera', vat: String.raw`CHE[- ]?\d{3}\.?\d{3}\.?\d{3}` },
  CY: { place: 'in Zypern', names: 'Zypern|Cyprus' },
  CZ: { place: 'in Tschechien', names: 'Tschechien|Tschechische Republik|Czech Republic|Czechia', vat: String.raw`CZ\d{8,10}` },
  DK: { place: 'in Dänemark', names: 'Dänemark|Denmark|Danmark', vat: String.raw`DK\d{8}` },
  EE: { place: 'in Estland', names: 'Estland|Estonia' },
  ES: { place: 'in Spanien', names: 'Spanien|Spain|España', vat: String.raw`ES[A-Z]\d{7}[A-Z\d]` },
  FI: { place: 'in Finnland', names: 'Finnland|Finland' },
  FR: { place: 'in Frankreich', names: 'Frankreich|France', vat: String.raw`FR[A-Z\d]{2}\d{9}` },
  GR: { place: 'in Griechenland', names: 'Griechenland|Greece' },
  HR: { place: 'in Kroatien', names: 'Kroatien|Croatia|Hrvatska', vat: String.raw`HR\d{11}` },
  HU: { place: 'in Ungarn', names: 'Ungarn|Hungary', vat: String.raw`HU\d{8}` },
  IE: { place: 'in Irland', names: 'Irland|Ireland' },
  IS: { place: 'in Island', names: 'Island|Iceland' },
  IT: { place: 'in Italien', names: 'Italien|Italy|Italia', vat: String.raw`IT\d{11}` },
  LI: { place: 'in Liechtenstein', names: 'Liechtenstein' },
  LT: { place: 'in Litauen', names: 'Litauen|Lithuania' },
  LU: { place: 'in Luxemburg', names: 'Luxemburg|Luxembourg', vat: String.raw`LU\d{8}` },
  LV: { place: 'in Lettland', names: 'Lettland|Latvia' },
  MT: { place: 'in Malta', names: 'Malta' },
  NL: { place: 'in den Niederlanden', names: 'Niederlande|Netherlands|Nederland', vat: String.raw`NL\d{9}B\d{2}` },
  NO: { place: 'in Norwegen', names: 'Norwegen|Norway|Norge' },
  PL: { place: 'in Polen', names: 'Polen|Poland|Polska', vat: String.raw`PL\d{10}` },
  PT: { place: 'in Portugal', names: 'Portugal' },
  RO: { place: 'in Rumänien', names: 'Rumänien|Romania' },
  SE: { place: 'in Schweden', names: 'Schweden|Sweden|Sverige', vat: String.raw`SE\d{12}` },
  SI: { place: 'in Slowenien', names: 'Slowenien|Slovenia', vat: String.raw`SI\d{8}` },
  SK: { place: 'in der Slowakei', names: 'Slowakei|Slovakia', vat: String.raw`SK\d{10}` },
};
const signs = Object.entries(countries).map(([code, { names, vat }]) => ({
  code,
  // Nur am Ende einer Anschrift, sonst zählt schon ein Hotel, das „Österreich“ heißt.
  address: new RegExp(String.raw`(?:^|,\s*|\b\d{4,5}\s[^,]*?[\s,]+)(?:${names})$`, 'iu'),
  ...(vat ? { vat: new RegExp(String.raw`(?<![A-Z\d])${vat}(?![A-Z\d])`) } : {}),
}));

const stay = /(?<!\p{L})(?:(?:\p{L}*hotel|hostel|gasthof|gasthaus|pension|übernachtung(?:en)?|logis|overnight|accommodation|ortstaxe|kurtaxe|city tax)(?!\p{L})|hotel)/iu;
/** Buchungsportale nennen ihren eigenen Sitz, und der sagt nichts darüber, wo das Hotel steht. */
const portal = /booking\.com|airbnb|expedia|hotels\.com|\bhrs\b|agoda|trivago/i;

/** In welchem Land jemand laut Beleg übernachtet hat. Fehlt bei Hotels in Deutschland, und wenn es nicht eindeutig ist. */
export function stayedIn(text: string): string | undefined {
  if (!stay.test(text) || portal.test(text)) return undefined;
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const found = signs.filter(({ address, vat }) => lines.some((l) => address.test(l) || vat?.test(l))).map((s) => s.code);
  if (found.length === 0 && /\bCHF\b/.test(text)) return 'CH';
  return found.length === 1 ? found[0] : undefined;
}

const portalName = 'online im SV-Meldeportal';
/** Frankreich und grundsätzlich auch Österreich verlangen den Antrag vor der Reise. Sonst geht es bei kurzen Reisen auch hinterher. */
const strict = ['FR', 'AT'];

const remote = /(?<!\p{L})(?:remote|online|virtuell\p{L}*|webinar\p{L}*|fernwartung|videokonferenz|videocall|per (?:video|telefon)|zoom|teams)(?!\p{L})/iu;
const travels = /(?<!\p{L})(?:anfahrt\p{L}*|anreise\p{L}*|abreise|fahrt(?:kosten|zeit|pauschale)?|reise(?:kosten|zeit|spesen|pauschale)|spesen|übernachtung\p{L}*|hotel\p{L}*|vor[- ]ort\p{L}*|on-?site|in-?house|kilometer(?:geld|pauschale)?)(?!\p{L})/iu;
const handsOn = /montage|montier|einbau|aufbau|installation|reparatur|wartung|schulung|workshop|seminar|training|vortrag|keynote|konferenz|messe|auftritt|fotoshooting/iu;

/** Ob Angebot oder Rechnung darauf schließen lassen, dass jemand zum Kunden fährt. Wer aus der Ferne arbeitet, braucht nichts zu beantragen. */
export const worksThere = (text: string): boolean => travels.test(text) || (handsOn.test(text) && !remote.test(text));

/** Was für einen Kunden im Ausland geschrieben wird. `text` sind Positionen, Einleitung und Schlusstext. */
export interface SaleAbroad { customer: string; country: string; kind: 'quotation' | 'invoice'; text: string; goodsInEu?: boolean }

/** Steuerfrei ist Ware ins EU-Ausland nur mit Nachweis, und den stellt der Kunde am ehesten gleich nach der Lieferung aus, § 17b UStDV. */
export function proofOfArrival({ customer, kind, goodsInEu }: SaleAbroad, today: string): Pitfall | undefined {
  if (kind !== 'invoice' || !goodsInEu) return undefined;
  return { key: `ankunft:${customer.toLowerCase()}:${today.slice(0, 4)}`, topic: 'ankunft_eu', text: `Deine Rechnung an ${customer.replace(/\.$/, '')} ist als Lieferung in ein anderes EU-Land steuerfrei. Dafür brauchst du einen Nachweis, dass die Ware dort angekommen ist. Lass dir den Empfang vom Kunden bestätigen oder heb das Zustellprotokoll des Paketdienstes auf. Fehlt der Nachweis, kann das Finanzamt die Umsatzsteuer von dir verlangen. Frag im Zweifel deinen Steuerberater.` };
}

/** Vor der Lieferung lässt sich noch klären, ob die Nummer des Kunden gilt. Danach schuldet im Zweifel der Verkäufer die Steuer, § 6a UStG. */
export function vatIdFirst({ customer, kind, goodsInEu }: SaleAbroad, today: string): Pitfall | undefined {
  if (kind !== 'quotation' || !goodsInEu) return undefined;
  return { key: `ustid:${customer.toLowerCase()}:${today.slice(0, 4)}`, topic: 'ustid_pruefen', text: `Dein Angebot an ${customer.replace(/\.$/, '')} ist als Lieferung in ein anderes EU-Land steuerfrei. Das gilt nur, wenn die USt-IdNr. des Kunden stimmt. Lass sie dir vor der Lieferung kostenlos vom Bundeszentralamt für Steuern bestätigen, am besten mit Namen und Anschrift, und heb die Antwort auf. Frag im Zweifel deinen Steuerberater.` };
}

/** Beim Angebot ist noch Zeit für den Antrag, bei der Rechnung ist die Reise meist vorbei. */
export function saleAbroad({ customer, country: code, kind, text }: SaleAbroad, today: string): Pitfall | undefined {
  const country = countries[code];
  if (!country || !worksThere(text)) return undefined;
  if (kind === 'invoice') return { key: afterwards(code, today), topic: 'reise_ausland', text: `${customer} sitzt ${country.place}. Hast du dort vor Ort gearbeitet, gehört dazu eine A1-Bescheinigung, auch wenn du selbstständig bist. ${late(code)}` };
  return { key: `a1-vorher:${code}:${today.slice(0, 4)}`, topic: 'reise_ausland', text: `${customer} sitzt ${country.place}. Fährst du für den Auftrag hin, denk bitte an die A1-Bescheinigung, auch wenn du selbstständig bist. ${strict.includes(code) ? `Beantrage sie dort immer vor der Reise, das geht ${portalName}.` : `Am besten beantragst du sie vor der Reise ${portalName}. Bei einzelnen Reisen bis zu einer Woche geht es meist auch nachträglich.`}` };
}

/** Hotelbeleg und Rechnung gehören oft zur selben Reise. Ein Hinweis genügt. */
const afterwards = (code: string, today: string) => `a1-danach:${code}:${today.slice(0, 4)}`;
const late = (code: string) => `Steht die Reise noch bevor, beantrage sie bitte gleich ${portalName}. Ist sie schon vorbei, geht das bei kurzen Reisen meist auch nachträglich, falls jemand danach fragt.${strict.includes(code) ? ' Beim nächsten Mal beantrage sie dort bitte vorher.' : ''}`;

/** Das Hotel ist oft erst nach der Reise dran. Dann hilft nur noch, zu wissen, dass es nachträglich geht. */
export function hotelAbroad(text: string, today: string): Pitfall | undefined {
  const code = stayedIn(text), country = code ? countries[code] : undefined;
  if (!code || !country) return undefined;
  return { key: afterwards(code, today), topic: 'reise_ausland', text: `Einer deiner Belege ist von einem Hotel ${country.place}. Hast du dort gearbeitet, gehört dazu eine A1-Bescheinigung, auch wenn du selbstständig bist. ${late(code)}` };
}
