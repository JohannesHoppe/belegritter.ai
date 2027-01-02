import type { BankLine } from './bankFile.ts';
import { collectiveContact, type Entry } from './books.ts';
import { companyKey, containsName, fold } from './rules.ts';
import { german } from './day.ts';
import { euro, foreignAmount, type Foreign } from './decide.ts';

/** Ein Beleg, der noch auf seine Zahlung wartet. Bei fremder Währung steht `euroCents` für den Wert zum Tageskurs. */
export interface Payable extends Entry { /** Gebühren aus Mahnungen zu dieser Rechnung. Der Kunde zahlt eine davon vielleicht mit. */ dunningFees?: number[]; foreign?: Foreign & { euroCents?: number } }

/** Ein Beleg, den noch niemand gebucht hat. `aside`: Um ihn kümmert sich der Nutzer selbst. */
export type Unbooked = Entry & { aside?: boolean };

export type Assignment =
  /** `sure` heißt: Die Zahlung passt auf den Cent, und kein anderer Beleg kommt infrage. */
  | { kind: 'vouchers'; ids: string[]; sure: boolean; /** Diese Verknüpfung muss der Nutzer in Lexware selbst anlegen. */ manual?: true; /** Die Zahlung deckt nur einen Teil des Belegs, der Rest bleibt daran offen. */ partial?: true; /** Erst muss eine frühere Zahlung zum selben Beleg zugeordnet sein. */ later?: true; /** Mehrere Kunden kommen gleich gut infrage. Welcher es ist, sagt der Nutzer im Gespräch. */ undecided?: true; discountCents?: number; /** So viel bleibt am Umsatz offen, weil noch Belege fehlen. */ overCents?: number; /** So viel mehr zahlte der Kunde, weil er die Mahngebühr mitzahlte. */ dunningCents?: number; /** So viel Euro ist der Beleg in fremder Währung wert: der Betrag, der wirklich abging. */ euroCents?: number; message: string }
  /** `missing` heißt: Geld ging ab, und auch unter den ungeprüften Belegen ist keiner, der passt. */
  /** `aside`: Den Beleg dazu gibt es, um ihn kümmert sich der Nutzer selbst. */
  | { kind: 'none'; missing?: true; aside?: true; /** Ein ungebuchter Beleg ist gemeint, sein Betrag ist aber ein anderer. */ differs?: true; message: string };

const incoming = ['invoice', 'downpaymentinvoice', 'salesinvoice', 'purchasecreditnote'];
const outgoing = ['purchaseinvoice', 'creditnote', 'salescreditnote'];
/** Welche Rechnungen eine Zahlung in dieser Richtung begleicht. */
export const billTypes = (cents: number): readonly string[] => (cents < 0 ? ['purchaseinvoice'] : ['invoice', 'salesinvoice']);
/** Welche Gutschriften so eine Zahlung mindern, wenn jemand Rechnung und Gutschrift verrechnet hat. */
export const creditTypes = (cents: number): readonly string[] => (cents < 0 ? ['purchasecreditnote'] : ['creditnote', 'salescreditnote']);
/** Höchster Anteil, der noch als Skonto gilt. */
export const maxDiscount = 0.03;
/** So weit darf die Abbuchung vom Tageskurs abweichen. Zahlungsdienste rechnen mit eigenem Kurs und Aufschlag. */
const maxRateGap = 0.07;
const maxCandidates = 12;
/** Hat der Kunde deshalb weniger gezahlt, darf der Rest nicht als Skonto gebucht werden. */
const returnWords = /retoure|r(?:ü|ue)ckgabe|r(?:ü|ue)cksendung|gutschrift|guthaben|reklamation|m(?:ä|ae)ngel|minderung/i;
/** Lastschriften kommen manchmal ein paar Tage vor dem Belegdatum. */
const daysBefore = 5;
const daysAfter = 90;
/** Ein ungeprüfter Beleg trägt oft noch keinen brauchbaren Namen. So nah am Umsatz genügt der Betrag für einen Hinweis. */
const daysNear = 20;

const compact = (text: string) => fold(text).replace(/[^\p{L}\p{N}]+/gu, '');

/** Ganze Belegnummer im Verwendungszweck. „T-8“ steckt nicht in „T-80“, und sehr kurze Nummern besagen nichts. */
function mentions(purpose: string, number: string | undefined): boolean {
  if (!number || compact(number).length < 4) return false;
  const pattern = [...compact(number)].join('[^\\p{L}\\p{N}]*');
  return new RegExp(`(?<![\\p{L}\\p{N}])${pattern}(?![\\p{L}\\p{N}])`, 'u').test(fold(purpose));
}

const without = (purpose: string, pattern: RegExp) => purpose.replace(pattern, ' | ');
const amounts = /(?<![\d.,])\d[\d.]*,\d{2}(?![\d.,]*\d)/g;
/** Was wie eine Belegnummer aussieht, aber ein Betrag oder ein Tag ist, fällt weg. */
export const numbersOnly = (purpose: string): string => without(without(purpose, amounts), dates);
const dates = /(?<!\d)(?:\d{1,2}\.\s?\d{1,2}\.(?:\s?\d{4}|\d{2})?|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{4}|\d{4}\/\d{1,2})(?!\d)/g;

/**
 * Nennt die Zahlung diesen Beleg? Beim selben Lieferanten genügt seine Nummer.
 * Geht das Geld an jemand anderen, kann eine kurze Zahl ebenso gut dessen Kundennummer sein und ein Datum zufällig wie eine Belegnummer aussehen.
 */
function names(line: BankLine, entry: Entry): boolean {
  const purpose = without(line.purpose, amounts);
  if (sameParty(line, entry)) return mentions(purpose, entry.number);
  return compact(entry.number ?? '').length >= 6 && mentions(without(purpose, dates), entry.number);
}

/** Eine Rechnungsnummer im Verwendungszweck, die zu diesem Beleg nicht passt: hinter dem Wort Rechnung oder gebaut wie seine eigene. */
function otherNumber(line: BankLine, number: string | undefined): string | undefined {
  if (!number) return undefined;
  const purpose = without(without(line.purpose, amounts), dates);
  const shape = (n: string) => compact(n).replace(/\d/g, '9');
  const written = /(?<!\p{L})(?:rechnung|re|rg|rnr|invoice)(?:s?-?(?:nummer|nr))?[\s.:#-]*(?:(?:nr|nummer|no)[\s.:#-]*)?([\p{L}\d][\p{L}\d/_-]*)/giu;
  const found = [...[...purpose.matchAll(written)].map((m) => m[1]!), ...purpose.split(/[\s,;:|]+/).filter((w) => /\p{L}/u.test(w) && shape(w) === shape(number))]
    .filter((w) => /\d/.test(w) && compact(w).length >= 4);
  const own = compact(number);
  return found.some((w) => compact(w).includes(own) || own.includes(compact(w))) ? undefined : found[0];
}

/** Bei Zahlungsdiensten wie PayPal steht deren Name am Umsatz und der Händler nur im Verwendungszweck. */
export function sameParty(line: BankLine, entry: Entry): boolean {
  const [supplier, payee] = [companyKey(entry.name), companyKey(line.name)].map(fold) as [string, string];
  return supplier.length >= 4 && (containsName(fold(`${line.name} | ${line.purpose}`), supplier) || (payee.length >= 4 && containsName(supplier, payee)));
}

/** Von wem der Beleg ist, weiß Lexware nicht. Er kann also auch von diesem Lieferanten sein. */
const nameless = (e: Entry) => e.name.trim() === '' || collectiveContact.test(e.name);

const label = (e: Payable) => `${e.number ?? 'ohne Nummer'} von ${e.name}${e.date ? ` vom ${german(e.date)}` : ''}`;
const open = (e: Entry) => e.openCents ?? 0;
const sum = (entries: Entry[]) => entries.reduce((s, e) => s + open(e), 0);
/** Was Rechnungen abzüglich der Gutschriften ergeben. */
const balance = (line: BankLine, entries: Entry[]) => entries.reduce((s, e) => s + (creditTypes(line.cents).includes(e.type) ? -open(e) : open(e)), 0);
const daysLate = (line: BankLine, entry: Entry) => entry.date ? (Date.parse(line.date) - Date.parse(entry.date)) / 86_400_000 : 0;
const byDate = (a: { date?: string }, b: { date?: string }) => (a.date ?? '').localeCompare(b.date ?? '');

/** Richtung und Zeit passen. */
const matters = (line: BankLine, e: Entry) => (line.cents < 0 ? outgoing : incoming).includes(e.type) && daysLate(line, e) >= -daysBefore;
const usable = (line: BankLine, entries: Payable[]) => entries.filter((e) => matters(line, e) && (open(e) > 0 || e.foreign?.euroCents !== undefined));

/** Gutschriften desselben Geschäftspartners, die noch niemand verrechnet hat. */
const credits = (line: BankLine, entries: Payable[]) => entries.filter((e) => creditTypes(line.cents).includes(e.type) && !e.foreign && open(e) > 0 && daysLate(line, e) >= -daysBefore && daysLate(line, e) <= daysAfter && (names(line, e) || sameParty(line, e)));
const offset = (bills: Payable[], credited: Payable[]): Assignment => ({ kind: 'vouchers', ids: [...bills, ...credited].map((e) => e.id), sure: false, message: `Bezahlt ${bills.map(label).join(' und ')}, verrechnet mit der Gutschrift ${credited.map((e) => `${label(e)} über ${euro(open(e))}`).join(' und ')}. Stimmt das?` });

/** Geld vom Kunden, das diese Rechnung nennt, ihr in Lexware aber noch nicht zugeordnet ist. Lexware führt sie deshalb mit einem zu hohen offenen Betrag. */
export const receivedFor = <L extends BankLine & { state: string; openCents?: number }>(invoice: Entry, lines: L[]): { date: string; cents: number }[] =>
  lines.filter((l) => l.cents > 0 && l.state !== 'assigned' && names(l, invoice)).map((l) => ({ date: l.date, cents: l.openCents ?? l.cents }));

/** Ob eine Zahlung zu dieser Rechnung sagt, dass der Kunde wegen einer Rückgabe weniger überwiesen hat. */
export const returnedFor = (invoice: Entry, lines: BankLine[]): boolean => lines.some((l) => l.cents > 0 && l.cents < invoice.grossCents && returnWords.test(l.purpose) && names(l, invoice));

export const bookItFirst = 'Zuordnen kann ich die Zahlung, sobald der Beleg gebucht ist.';
/** Ein Teil der Zahlung hängt schon an Belegen. Was fehlt, ist nur noch der Beleg über den Rest, auch wenn es eine Sammelabrechnung dazu gibt. */
export const forRest = <M extends Assignment>(match: M, cents: number): M | Assignment => (match.kind === 'none' && (match.missing || match.aside || match.differs) ? { kind: 'none', ...(cents < 0 ? { missing: true as const } : {}), message: `Ein Teil ist zugeordnet. Zu den übrigen ${euro(Math.abs(cents))} fehlt noch ein Beleg.` } : match);

/** Verknüpfen kann Belegritter nur gebuchte Rechnungen. Ein Beleg in fremder Währung muss erst mit dem abgebuchten Betrag gebucht sein. Eine Gutschrift geht nur zusammen mit einer Rechnung, sonst sagt er, was der Nutzer selbst tun muss. */
export function markManual(assignments: Assignment[], entries: Payable[]): Assignment[] {
  const bills = ['purchaseinvoice', 'salesinvoice', 'invoice'], credited = new Set(entries.filter((e) => ['purchasecreditnote', 'creditnote', 'salescreditnote'].includes(e.type)).map((e) => e.id));
  const manual = new Set(entries.filter((e) => e.foreign !== undefined || e.status === 'unchecked' || !bills.includes(e.type)).map((e) => e.id));
  const bookFirst = new Set(entries.filter((e) => e.foreign && e.type === 'purchaseinvoice').map((e) => e.id));
  return assignments.map((a) => (a.kind === 'vouchers' && a.ids.some((id) => manual.has(id) && !(credited.has(id) && a.ids.some((other) => !manual.has(other)))) ? { ...a, sure: false, manual: true, message: `${a.message.replace(/ Stimmt das\?$/, '')} ${a.ids.every((id) => bookFirst.has(id) || !manual.has(id)) ? bookItFirst : 'Verknüpfen kann ich das nicht, das geht nur in Lexware selbst.'}` } : a));
}

/** Was der Nutzer einmal gelöst hat, ordnet Belegritter nicht von allein wieder zu, auch wenn alles passt. */
export const careful = <M extends { kind: string; message: string }>(match: M, released: boolean): M => (released && match.kind !== 'none' ? { ...match, sure: false, message: `Du hast diese Zahlung schon einmal gelöst. ${match.message}` } : match);

/** In Euro muss der Betrag auf den Cent stimmen, bei fremder Währung nur in der Nähe des Tageskurses liegen. */
function fits(line: BankLine, entry: Payable): boolean {
  const amount = Math.abs(line.cents);
  const estimate = entry.foreign?.euroCents;
  return estimate === undefined ? open(entry) === amount : Math.abs(amount - estimate) <= estimate * maxRateGap;
}

/**
 * Sucht zu jeder Bewegung auf Bank oder Kasse die Belege, die sie bezahlt. Die Ergebnisse stehen in der Reihenfolge der Umsätze.
 * `unchecked` sind Belege, die in Lexware noch niemand gebucht hat. Verknüpfen lassen sie sich nicht, aber sie erklären, warum ein Beleg zu fehlen scheint.
 * Zuerst zählen genannte Belegnummern. Wo keine steht, arbeitet er sich in der Zeit nach vorn: der älteste Umsatz gehört zum ältesten Beleg desselben Lieferanten.
 * Fehlt mittendrin eine Abbuchung, rückte so jede folgende einen Monat weiter. Liegt ein anderer Beleg näher an der Abbuchung, schlägt er deshalb den vor und fragt.
 */
export function assignPayments(lines: BankLine[], entries: Payable[], unchecked: Unbooked[] = []): Assignment[] {
  const results = new Map<BankLine, Assignment>();
  const sorted = [...lines].sort(byDate);
  let left = [...entries].sort(byDate);
  // Ein Beleg, der nur vermutlich vergeben ist, macht auch die folgenden Zuordnungen unsicher.
  const guessed: Payable[] = [];
  // Belege, von denen eine frühere Zahlung in dieser Liste erst einen Teil deckt.
  const begun = new Set<string>();
  const settle = (line: BankLine, result: Assignment) => {
    results.set(line, result);
    if (result.kind === 'none') return;
    if (result.kind === 'vouchers' && result.partial) {
      left = left.map((e) => (result.ids.includes(e.id) ? { ...e, openCents: open(e) - Math.abs(line.cents) } : e));
      for (const id of result.ids) begun.add(id);
      return;
    }
    const taken = left.filter((e) => result.ids.includes(e.id));
    if (!result.sure) guessed.push(...taken);
    if (result.kind === 'vouchers' && result.undecided) return;
    left = left.filter((e) => !taken.includes(e));
  };
  for (const line of sorted) {
    const found = byNumber(line, usable(line, left), unchecked, credits(line, left));
    // In Lexware ist der Beleg noch ganz offen, bis die erste Teilzahlung daran hängt.
    const later = found?.kind === 'vouchers' && found.ids.some((id) => begun.has(id));
    if (found) settle(line, later ? { ...found, sure: false, later: true, message: `${found.message} Ordne zuerst die frühere Teilzahlung zu, dann geht auch diese.` } : found);
  }
  // Eine bloße Vermutung nimmt keiner Zahlung den Beleg weg, zu der auch der Name passt. Deshalb kommt sie zuletzt.
  const later: BankLine[] = [];
  const unnamed = sorted.filter((l) => !results.has(l)), waitingThen = left;
  for (const [i, line] of sorted.entries()) {
    if (results.has(line)) continue;
    const matches = usable(line, left).filter((e) => sameParty(line, e) && fits(line, e) && daysLate(line, e) <= daysAfter);
    const oldest = matches[0];
    if (!oldest) { later.push(line); continue; }
    // Zwei Kunden mit ähnlichem Namen und demselben Betrag: Der Ältere ist nicht wahrscheinlicher.
    const others = matches.filter((e) => companyKey(e.name) !== companyKey(oldest.name));
    if (others.length > 0) {
      settle(line, { kind: 'vouchers', ids: [oldest, ...others].map((e) => e.id), sure: false, undecided: true, message: `Der Betrag passt zu ${[oldest, ...others].map(label).join(' und genauso zu ')}. Welcher ist es? Sag mir im Gespräch die Nummer.` });
      continue;
    }
    // Gleich viele Zahlungen wie Belege gehen der Reihe nach auf.
    const alike = sorted.slice(i).filter((l) => !results.has(l) && sameParty(l, oldest) && fits(l, oldest)), same = left.filter((e) => sameParty(line, e) && fits(line, e));
    // Wer mehrere Rechnungen auf einmal bezahlt oder eine angezahlt hat, zahlt nicht im Takt der Rechnungen.
    const near = line.cents < 0 && !matches.some((e) => begun.has(e.id)) ? nearest(line, matches) : undefined;
    const shared = near && unnamed.some((l) => l !== line && sameParty(l, near) && fits(l, near) && nearest(l, waitingThen.filter((e) => sameParty(l, e) && fits(l, e))) === near);
    const chosen = near && !shared ? near : oldest;
    const waiting = alike.filter((l) => usable(l, same).length === matches.length).length;
    const clear = matches.length === 1 || (chosen === oldest && waiting === matches.length);
    const amount = Math.abs(line.cents);
    // Bei gleichen Beträgen jeden Monat kann die Zahlung auch zu einem Beleg gehören, den noch niemand gebucht hat.
    const unbooked = unchecked.find((e) => !e.aside && e.id !== chosen.id && matters(line, e) && e.grossCents === amount && (nameless(e) ? Math.abs(daysLate(line, e)) <= daysNear : sameParty(line, e) && daysLate(line, e) <= daysAfter));
    const other = otherNumber(line, chosen.number);
    const doubtful = unbooked !== undefined || other !== undefined || guessed.some((e) => sameParty(line, e) && fits(line, e)) || begun.has(chosen.id) || daysLate(line, chosen) < 0;
    const foreign = chosen.foreign;
    settle(line, {
      kind: 'vouchers', ids: [chosen.id], sure: clear && !doubtful, ...(foreign ? { euroCents: amount } : {}),
      message: (foreign ? `Bezahlt ${label(chosen)} über ${foreignAmount(foreign)}. Abgebucht wurden ${euro(amount)}, dieser Betrag gilt.` : `Bezahlt ${label(chosen)}, Name und Betrag passen.`)
        + (matches.length > 1 ? ` ${matches.length} Belege kommen infrage, ${chosen === oldest ? 'das ist der älteste' : 'dieser liegt am nächsten an der Zahlung'}.` : '')
        + (begun.has(chosen.id) ? ' Das wäre der Rest nach der Anzahlung, ordne zuerst die zu.' : '')
        + (other ? ` Die Zahlung nennt aber „${other}“, dieser Beleg fehlt mir.` : '')
        + (unbooked ? ` Genauso passt ${nameless(unbooked) ? 'ein Beleg ohne Lieferanten' : label(unbooked)}, er ist aber noch nicht gebucht.` : '')
        + (clear && !doubtful ? '' : ' Stimmt das?'),
    });
  }
  for (const line of later) settle(line, withoutOrder(line, usable(line, left), credits(line, left), left.filter((e) => e.foreign && e.foreign.euroCents === undefined && matters(line, e) && daysLate(line, e) <= daysAfter && (names(line, e) || sameParty(line, e))), unchecked));
  return lines.map((l) => results.get(l)!);
}

/** Der Beleg, der zeitlich am nächsten an der Zahlung liegt, wenn er nah genug ist. */
function nearest(line: BankLine, entries: Payable[]): Payable | undefined {
  const [first] = entries.filter((e) => e.date && daysLate(line, e) >= -daysBefore && daysLate(line, e) <= daysNear).sort((a, b) => Math.abs(daysLate(line, a)) - Math.abs(daysLate(line, b)));
  return first;
}

const withFee = (e: Payable, fee: number): Assignment => ({ kind: 'vouchers', ids: [e.id], sure: false, dunningCents: fee, message: `Bezahlt ${label(e)} und dazu ${euro(fee)} Mahngebühr. Stimmt das?` });

function byNumber(line: BankLine, candidates: Payable[], unchecked: Entry[], credited: Payable[]): Assignment | undefined {
  const named = candidates.filter((e) => names(line, e));
  if (named.length === 0) return undefined;
  const amount = Math.abs(line.cents);
  const ids = named.map((e) => e.id);
  const which = named.map(label).join(' und ');
  if (new Set(named.map((e) => compact(e.number!))).size < named.length) return { kind: 'vouchers', ids, sure: false, message: `Die genannte Nummer gibt es mehrfach: ${which}. Welcher Beleg ist gemeint?` };
  const [only] = named;
  if (named.length === 1 && only!.foreign) {
    const close = fits(line, only!);
    return { kind: 'vouchers', ids, sure: close, euroCents: amount, message: `Bezahlt ${which} über ${foreignAmount(only!.foreign)}. Abgebucht wurden ${euro(amount)}${close ? ', dieser Betrag gilt.' : `, zum Tageskurs wären es ${euro(only!.foreign.euroCents!)}. Stimmt das?`}` };
  }
  if (named.some((e) => e.foreign)) return { kind: 'vouchers', ids, sure: false, message: `Nennt ${which}, zum Teil in fremder Währung. Bitte ansehen.` };
  const missing = sum(named) - amount;
  if (missing === 0) return { kind: 'vouchers', ids, sure: true, message: `Bezahlt ${which}.` };
  // Genau um eine offene Gutschrift zu wenig: Dann ist sie verrechnet und kein Skonto.
  const same = missing > 0 ? credited.filter((e) => open(e) === missing) : [], several = missing > 0 && same.length === 0 && credited.length <= maxCandidates ? onlyCombination(credited, (chosen) => sum(chosen) === missing) : undefined;
  if (same.length === 1 || several) return offset(named, several ?? same);
  if (named.length === 1 && only!.dunningFees?.includes(-missing)) return withFee(only!, -missing);
  const returned = missing > 0 ? returnWords.exec(line.purpose)?.[0] : undefined;
  const both = returned && /skonto/i.test(line.purpose);
  if (returned) return { kind: 'vouchers', ids, sure: false, message: `Bezahlt ${which}, aber es fehlen ${euro(missing)}. Im Verwendungszweck ${both ? `stehen „Skonto“ und „${returned}“. Ein Teil davon ist also Skonto, zum anderen gehört eine Gutschrift` : `steht „${returned}“, dazu gehört also eine Gutschrift und kein Skonto`}. Ordnest du die Zahlung zu, bleiben ${euro(missing)} offen, bis die Gutschrift da ist.`, ...(named.length === 1 ? { partial: true } : {}) };
  if (missing > 0 && missing <= sum(named) * maxDiscount) return { kind: 'vouchers', ids, sure: false, discountCents: missing, message: `Bezahlt ${which}. Es fehlen ${euro(missing)}, vermutlich Skonto.` };
  // Die Zahlung nennt noch einen Beleg, den niemand gebucht hat.
  const waiting = missing < 0 ? unchecked.filter((e) => outgoing.includes(e.type) === line.cents < 0 && names(line, e)) : [], [first] = waiting;
  if (first) return { kind: 'vouchers', ids, sure: false, message: `Bezahlt ${named.length + waiting.length} Belege: ${which}${waiting.map((e) => ` und ${label(e)}`).join('')}. ${waiting.length === 1 ? `${first.number} ist` : `${waiting.map((e) => e.number).join(' und ')} sind`} noch nicht gebucht. Buch ${waiting.length === 1 ? 'ihn' : 'sie'} zuerst${sum(named) + waiting.reduce((s, e) => s + e.grossCents, 0) === amount ? ', dann geht der Betrag genau auf' : ''}.` };
  if (missing > 0 && named.length === 1) return { kind: 'vouchers', ids, sure: false, partial: true, message: `Bezahlt einen Teil von ${which}: ${euro(amount)} von ${euro(sum(named))}. Danach sind noch ${euro(missing)} offen.` };
  return { kind: 'vouchers', ids, sure: false, message: `Nennt ${which}, aber offen sind ${euro(sum(named))} und gezahlt wurden ${euro(amount)}.` };
}

/** Kein Beleg passt nach Name und Betrag. Was dann noch denkbar ist, entscheidet immer der Nutzer. */
function withoutOrder(line: BankLine, candidates: Payable[], credited: Payable[], withoutRate: Payable[], all: Unbooked[]): Assignment {
  const unchecked = all.filter((e) => !e.aside);
  const amount = Math.abs(line.cents);
  const inEuro = candidates.filter((e) => !e.foreign && daysLate(line, e) <= daysAfter);
  const party = inEuro.filter((e) => sameParty(line, e));
  const combination = party.length <= maxCandidates ? onlyCombination(party, (chosen) => sum(chosen) === amount) : undefined;
  if (combination) return { kind: 'vouchers', ids: combination.map((e) => e.id), sure: false, message: `Könnte zusammen ${combination.map(label).join(' und ')} bezahlen. Stimmt das?` };
  const bills = party.filter((e) => billTypes(line.cents).includes(e.type)), settled = credited.length > 0 && bills.length + credited.length <= maxCandidates ? onlyCombination([...bills, ...credited], (chosen) => balance(line, chosen) === amount) : undefined;
  if (settled) return offset(settled.filter((e) => !credited.includes(e)), settled.filter((e) => credited.includes(e)));
  const dunned = party.filter((e) => e.dunningFees?.includes(amount - open(e)));
  if (dunned.length === 1) return withFee(dunned[0]!, amount - open(dunned[0]!));
  const byAmount = inEuro.filter((e) => open(e) === amount);
  if (byAmount.length === 1) return { kind: 'vouchers', ids: [byAmount[0]!.id], sure: false, message: `Der Betrag passt zu ${label(byAmount[0]!)}, der Name nicht. Gehört das zusammen?` };
  if (withoutRate[0]) return { kind: 'none', message: `Könnte ${label(withoutRate[0])} über ${foreignAmount(withoutRate[0].foreign!)} bezahlen, aber der Tageskurs fehlt mir gerade. Versuch es später noch einmal.` };
  if (line.cents < 0) {
    const passes = (e: Unbooked) => outgoing.includes(e.type) && e.grossCents === amount && (sameParty(line, e) ? daysLate(line, e) >= -daysBefore && daysLate(line, e) <= daysAfter : e.date !== undefined && Math.abs(daysLate(line, e)) <= daysNear);
    const waiting = unchecked.find(passes);
    if (waiting) return { kind: 'none', message: `Dazu passt ${waiting.name ? label(waiting) : 'ein Beleg ohne Lieferanten'}, der noch nicht gebucht ist. Buche ihn zuerst.` };
    const mine = unchecked.filter((e) => outgoing.includes(e.type) && e.grossCents !== undefined && sameParty(line, e) && daysLate(line, e) >= -daysBefore && daysLate(line, e) <= daysAfter), named = mine.filter((e) => names(line, e));
    if (named.length > 1 && named.reduce((total, e) => total + e.grossCents!, 0) === amount) return { kind: 'none', message: `Dazu passen zusammen ${named.map(label).join(' und ')}. Sie sind noch nicht gebucht, buche sie zuerst.` };
  }
  const aside = all.find((e) => e.aside && outgoing.includes(e.type) === line.cents < 0 && (names(line, e) || (e.grossCents === amount && sameParty(line, e) && Math.abs(daysLate(line, e)) <= daysNear)));
  if (aside) return { kind: 'none', aside: true, message: `Gehört wohl zu ${label(aside)}. Um diesen Beleg kümmerst du dich selbst, ich buche hier nichts.` };
  // Der Beleg ist da, nur nicht gebucht. Dann hilft es nicht, ihn im Postfach zu suchen, auch wenn der Betrag abweicht.
  const meant = unchecked.filter((e) => outgoing.includes(e.type) === line.cents < 0 && names(line, e)), total = meant.reduce((s, e) => s + e.grossCents, 0);
  if (meant.length > 0) {
    const [is, it] = meant.length === 1 ? ['Er ist', 'ihn'] : ['Sie sind', 'sie'];
    return { kind: 'none', ...(total === amount ? {} : { differs: true }), message: `Gehört laut Verwendungszweck zu ${meant.map(label).join(' und ')}. ${total > 0 ? `${meant.length === 1 ? 'Der Beleg lautet' : 'Zusammen lauten sie'} auf ${euro(total)}, gezahlt wurden ${euro(amount)}. ` : ''}${is} noch nicht gebucht, klär ${it} zuerst.` };
  }
  if (line.cents > 0 && /anzahlung|vorauszahlung|vorkasse|abschlag/i.test(line.purpose)) return { kind: 'none', message: `Laut Verwendungszweck ist das eine Anzahlung: „${line.purpose}“. Üblich ist dafür eine Abschlagsrechnung, und die finde ich nicht.` };
  return { kind: 'none', ...(line.cents < 0 ? { missing: true } : {}), message: `Zu „${line.name}“ über ${euro(amount)} gibt es keinen offenen Beleg.` };
}

/** Belege, die zusammen genau den Betrag ergeben, wenn es nur eine solche Auswahl gibt. */
function onlyCombination(entries: Payable[], fitting: (chosen: Payable[]) => boolean): Payable[] | undefined {
  let found: Payable[] | undefined;
  for (let mask = 1; mask < 1 << entries.length; mask++) {
    const chosen = entries.filter((_, i) => mask & (1 << i));
    if (chosen.length < 2 || !fitting(chosen)) continue;
    if (found) return undefined;
    found = chosen;
  }
  return found;
}

/**
 * Wie `assignPayments`, wenn einige Zahlungen schon jemand anders gebucht hat. Derselbe Beleg kann zu so einer und zu einer offenen passen.
 * Die schon gebuchte nimmt ihn der offenen dann nicht weg, aber sicher ist es auch nicht.
 */
export function assignAround<L extends BankLine>(elsewhere: (line: L) => boolean, lines: L[], entries: Payable[], unchecked: Unbooked[] = []): Assignment[] {
  const found = assignPayments(lines, entries, unchecked), held = new Set<string>(), taken = new Set<string>();
  for (const [i, a] of found.entries()) if (a.kind === 'vouchers') for (const id of a.ids) (elsewhere(lines[i]!) ? held : taken).add(id);
  const without = lines.flatMap((line, at) => (found[at]!.kind === 'none' && !elsewhere(line) ? [{ line, at }] : [])), spare = entries.filter((e) => held.has(e.id) && !taken.has(e.id));
  if (spare.length === 0) return found;
  for (const [i, a] of assignPayments(without.map((w) => w.line), spare).entries()) if (a.kind === 'vouchers') found[without[i]!.at] = { ...a, sure: false, message: `Dieser Beleg passt auch zu einer Zahlung, die du abgehakt hast. ${a.message}` };
  return found;
}
