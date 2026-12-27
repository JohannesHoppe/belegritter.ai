/** Was der Belegritter über Testzeit und Abo weiß. Schutz vor Tricks ist das nicht: Wer will, baut ihn sich ohne diese Prüfung. */
export interface License {
  /** Zufällige Nummer dieser Installation. Unter ihr findet Stripe das Abo, sie verrät nichts über den Betrieb. */
  id: string;
  /** Der erste Tag mit dem eigenen Lexware-Konto. Der Übungsbetrieb zählt nicht. */
  startedOn: string;
  /** Der Nutzer hat die Bezahlseite geöffnet. Vorher gibt es nichts nachzufragen. */
  ordered?: true;
  /** Der letzte bezahlte Tag. */
  paidUntil?: string;
  /** Was er dazu im Gespräch zuletzt gesagt hat, damit er sich nicht wiederholt. */
  told?: Telling;
}

export type Telling = 'week' | 'day' | 'over';
export type LicenseState = { kind: 'trial'; daysLeft: number; /** Erst kurz vor dem Ende spricht der Belegritter davon. */ remind: boolean } | { kind: 'paid' } | { kind: 'over'; paidBefore: boolean };

export const trialDays = 30;
const remindDays = 7;
/** So lange geht es nach dem letzten bezahlten Tag weiter. Ohne Internet oder bei einer verspäteten Abbuchung soll niemand mitten in der Arbeit stehen. */
const graceDays = 7;

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

export function licenseState({ startedOn, paidUntil }: License, today: string): LicenseState {
  if (paidUntil !== undefined && daysBetween(paidUntil, today) <= graceDays) return { kind: 'paid' };
  const daysLeft = Math.min(trialDays, trialDays - daysBetween(startedOn, today));
  return daysLeft > 0 ? { kind: 'trial', daysLeft, remind: daysLeft <= remindDays } : { kind: 'over', paidBefore: paidUntil !== undefined };
}

/** Ein Abo gilt bis zum letzten bezahlten Tag, auch nach einer Kündigung. Erst danach ist wieder zu fragen. */
export const mustAsk = ({ ordered, paidUntil }: License, today: string): boolean => ordered === true && (paidUntil === undefined || today > paidUntil);

export const price = '9 € im Monat oder 90 € im Jahr, zuzüglich Umsatzsteuer';

/** Der Satz über der Seite und im Gespräch. In den ersten Wochen und mit Abo gibt es nichts zu sagen. */
export function licenseText(state: LicenseState): string | undefined {
  if (state.kind === 'over') return `${state.paidBefore ? 'Dein Abo ist abgelaufen' : `Deine ${trialDays} Testtage sind vorbei`}. Mit einem Abo arbeite ich sofort weiter: ${price}. Deine Regeln und das Logbuch kannst du auch so ansehen.`;
  if (state.kind !== 'trial' || !state.remind) return undefined;
  return `${state.daysLeft === 1 ? 'Heute ist dein letzter Testtag' : `Du testest den Belegritter noch ${state.daysLeft} Tage kostenlos`}. Möchtest du ihn behalten? Das Abo kostet ${price}. Wenn nicht, musst du nichts tun.`;
}

export const tellingOf = (state: LicenseState): Telling | undefined => (state.kind === 'over' ? 'over' : state.kind === 'trial' && state.remind ? (state.daysLeft === 1 ? 'day' : 'week') : undefined);

/** Damit der Assistent antworten kann, wenn der Nutzer nach Preis oder Testzeit fragt. */
export const licenseFacts = (state: LicenseState): string => `Der Nutzer ${state.kind === 'paid' ? 'hat ein Abo des Belegritters' : state.kind === 'trial' ? `testet den Belegritter kostenlos, noch ${state.daysLeft} Tage` : 'hat kein Abo des Belegritters mehr'}. Das Abo kostet ${price}, bezahlt wird über Stripe. Kündigen geht jederzeit zum Ende des bezahlten Zeitraums. Sprich nur davon, wenn er danach fragt.`;

export function storedLicense(text: string | undefined): License | undefined {
  if (!text) return undefined;
  try {
    const found = JSON.parse(text) as Partial<License> | null, day = /^\d{4}-\d{2}-\d{2}$/;
    return typeof found?.id === 'string' && typeof found.startedOn === 'string' && day.test(found.startedOn) && (found.paidUntil === undefined || day.test(found.paidUntil)) ? found as License : undefined;
  } catch { return undefined; }
}
