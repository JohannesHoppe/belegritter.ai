/** Was in den allgemeinen Einstellungen von Lexware über den Betrieb steht. Die Public API nennt davon nichts. */
export interface CompanyFacts {
  /** So wie Lexware es nennt: „Einzelunternehmen“, „Freiberufler“, „Gesellschaft mit beschränkter Haftung (GmbH)“. */
  legalForm: string;
  /** `cash`: Einnahmenüberschussrechnung, `balance`: Bilanz. */
  profit?: 'cash' | 'balance';
  /** Wann die Umsatzsteuer fällig wird: mit der Zahlung (Ist) oder mit der Rechnung (Soll). */
  vatDue?: 'payment' | 'invoice';
  /** Der Kontenrahmen, etwa „SKR 04“. */
  chart?: string;
}
/** Zu welchem Betrieb die Angaben gehören und von wann sie sind. */
export interface StoredFacts { organizationId: string; readOn: string; facts: CompanyFacts }

/** Solche Angaben ändern sich höchstens alle paar Jahre. Einmal im Monat sieht der Belegritter trotzdem nach, sonst nur auf Wunsch. */
const goodForDays = 30;
export function isStale(stored: StoredFacts | undefined, today: string): boolean {
  const days = stored ? (Date.parse(today) - Date.parse(stored.readOn)) / 86_400_000 : Infinity;
  return !(days >= 0 && days < goodForDays);
}

/** Was unleserlich oder von einem anderen Betrieb ist, zählt nicht. Dann liest er neu. */
export function storedFacts(text: string | undefined, organizationId: string): StoredFacts | undefined {
  if (!text) return undefined;
  try {
    const found = JSON.parse(text) as Partial<StoredFacts> | null;
    return found?.organizationId === organizationId && typeof found.readOn === 'string' && typeof found.facts?.legalForm === 'string' ? found as StoredFacts : undefined;
  } catch { return undefined; }
}

/** Zeile für Zeile für den Nutzer. */
export function factsLines({ legalForm, profit, vatDue, chart }: CompanyFacts, { taxFree, smallBusiness }: { taxFree: boolean; smallBusiness: boolean }): string[] {
  return [
    `Unternehmenstyp: ${legalForm}`,
    ...(profit ? [`Gewinnermittlung: ${profit === 'cash' ? 'Einnahmenüberschussrechnung (EÜR)' : 'Bilanz'}`] : []),
    `Umsatzsteuer: ${smallBusiness ? 'keine, du bist Kleinunternehmer' : taxFree ? 'keine, deine Leistungen sind steuerfrei' : vatDue === 'payment' ? 'fällig, wenn der Kunde zahlt (Ist-Versteuerung)' : vatDue === 'invoice' ? 'fällig mit der Leistung (Soll-Versteuerung)' : 'ja'}`,
    ...(chart ? [`Kontenrahmen: ${chart}`] : []),
  ];
}

/** Dasselbe für den Assistenten, samt dem, was daraus folgt. */
export function factsText({ legalForm, profit, vatDue, chart }: CompanyFacts, taxFree: boolean): string {
  return [
    `In den Einstellungen von Lexware steht als Unternehmenstyp: ${legalForm}. Frag nicht nach der Rechtsform.`,
    profit === 'cash' ? 'Den Gewinn ermittelt der Betrieb mit der Einnahmenüberschussrechnung (EÜR): Es zählt, wann Geld fließt.' : '',
    profit === 'balance' ? 'Der Betrieb macht eine Bilanz: Auch offene Rechnungen zählen schon.' : '',
    // Ohne Umsatzsteuer hat die Angabe keine Bedeutung, in Lexware steht sie trotzdem da.
    taxFree || !vatDue ? '' : vatDue === 'payment' ? 'Die Umsatzsteuer wird fällig, wenn der Kunde zahlt (Ist-Versteuerung).' : 'Die Umsatzsteuer wird mit der Leistung fällig, auch wenn der Kunde noch nicht gezahlt hat (Soll-Versteuerung).',
    chart ? `Der Kontenrahmen ist ${chart}.` : '',
    'Sagt der Nutzer etwas anderes, weis ihn darauf hin, was in Lexware eingestellt ist.',
  ].filter(Boolean).join(' ');
}
