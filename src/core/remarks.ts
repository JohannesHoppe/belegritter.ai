import { splitInvoices } from './eInvoice.ts';

const aboutTax = /steuerschuld|reverse[- ]?charge|§ ?\d+\w? .*ustg|(?<!\p{L})(?:umsatz|mehrwert)?steuer(?!\p{L})|(?<!\p{L})(?:ust|mwst|vat)(?!\p{L})|steuerfrei|steuerbefreit|kleinunternehmer|innergemeinschaftlich/iu;
const aboutPayment = /skonto|lastschrift|abgebucht|eingezogen|einbehalten|verrechnet|auszahlung|zuzahlung|(?:dankend|bar) erhalten|bereits (?:bezahlt|beglichen)|anzahlung|debited|deducted|settled|already paid/iu;
/** Kennungen, Kontonummern und Telefonnummern. Mit ihnen fängt der Assistent nichts an, und sie sollen nicht hinaus. */
const identifier = /\d(?:[ /-]?\d){7,}|@/;
/** Wer genannt ist, gehört nicht zum Hinweis und soll nicht hinaus. */
const person = /(?<!\p{L})(?:herrn?|frau|patient(?:in)?|mr|mrs|ms)(?!\p{L})/iu;
const longest = 400, most = 5;
/** Eine kürzere Zeile hört von selbst auf und ist nicht umbrochen. */
const fullLine = 60;

/** Fügt Sätze zusammen, die im Druck über mehrere Zeilen gehen. Halbiert sagten sie dem Assistenten etwas anderes. */
function sentences(lines: string[]): string[] {
  const joined: string[] = [];
  let goesOn = false;
  for (const line of lines) {
    if (goesOn && line) joined.push(`${joined.pop()!} ${line}`);
    else joined.push(line);
    goesOn = line.length >= fullLine && !/(?:[.!?:\d]|€|EUR|%)$/.test(line);
  }
  return joined;
}

/** Was der Beleg zu Steuer und Zahlung sagt, je Satz ein Eintrag. Nur solche Sätze, nie der ganze Text: Sie gehen an den Assistenten. */
export function remarksOf(text: string): string[] {
  const lines = splitInvoices(text).rest.normalize('NFC').split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim());
  const found = sentences(lines).filter((l) => l.length <= longest && /\p{L}{3}/u.test(l) && (aboutTax.test(l) || aboutPayment.test(l)) && !identifier.test(l) && !person.test(l));
  return [...new Set(found)].slice(0, most);
}
