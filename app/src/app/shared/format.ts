const EURO = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const DOLLAR = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'USD' });
const MOMENT = new Intl.DateTimeFormat('de-DE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const MONTH = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' });
const CLOCK = new Intl.DateTimeFormat('de-DE', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

/** Ganze Cent als Betrag; ohne Betrag sagt der Text das. */
export function euro(cents: number | undefined): string {
  return cents === undefined ? 'Betrag unbekannt' : EURO.format(cents / 100);
}

/** Fertige Sätze vom Server: Zwischen Zahl und Währung bricht keine Zeile um. */
export function glued(text: string): string {
  return text.replace(/(\d) (?=[€%])/g, '$1\u00a0');
}

/** Millionstel Dollar, wie KI-Anbieter abrechnen. Auch der kleinste Betrag steht nicht als null da. */
export function dollars(micros: number): string {
  if (micros > 0 && micros < 10_000) return 'weniger als 0,01 $';
  return DOLLAR.format(micros / 1_000_000);
}

/** `JJJJ-MM-TT` als `TT.MM.JJJJ`, ohne Umweg über eine Zeitzone. */
export function day(iso: string | undefined): string {
  return iso ? iso.split('-').reverse().join('.') : 'Datum unbekannt';
}

/** `JJJJ-MM` als „März 2026“. */
export function monthName(month: string): string {
  const [year, number] = month.split('-').map(Number);
  return MONTH.format(new Date(year ?? 0, (number ?? 1) - 1, 1));
}

export function moment(iso: string): string {
  return MOMENT.format(new Date(iso));
}

export function clock(iso: string): string {
  return CLOCK.format(new Date(iso));
}
