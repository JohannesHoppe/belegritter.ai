/** Die Version von Lexware Office, die der Betrieb gebucht hat, so wie sie dort unter „Mein Vertrag“ steht. */
export interface Tariff {
  name: string;
  /** Ob sie alles enthält, was der Belegritter braucht. */
  enough: boolean;
  /** In der Testphase ist alles frei. Danach entscheidet sich der Nutzer, vielleicht für zu wenig. */
  trial: boolean;
}
export interface StoredTariff { organizationId: string; readOn: string; tariff: Tariff }

/** `features` nennt Lexware selbst zum Vertrag. Die Public API gibt es nur in der Version XL, auch unter älteren Namen. Ohne die Liste entscheidet der Name. */
export function tariffFrom(name: string, features?: readonly string[]): Tariff | undefined {
  const trial = /Testphase|\btrial\b/i.test(name), size = /(?<![\p{L}\d])(XL|[SML])(?![\p{L}\d])/u.exec(name)?.[1];
  const enough = features ? features.includes('PUBLIC_API') : trial || (size ? size === 'XL' : undefined);
  return enough === undefined ? undefined : { name, enough, trial };
}

/** Reicht die Version nicht, sieht der Belegritter bei jedem Start nach, damit der Hinweis bald verschwindet. */
export function tariffIsStale(stored: StoredTariff | undefined, today: string): boolean {
  if (!stored?.tariff.enough) return true;
  const days = (Date.parse(today) - Date.parse(stored.readOn)) / 86_400_000;
  return !(days >= 0 && days < (stored.tariff.trial ? 1 : 30));
}

/** Was unleserlich oder von einem anderen Betrieb ist, zählt nicht. */
export function storedTariff(text: string | undefined, organizationId: string): StoredTariff | undefined {
  if (!text) return undefined;
  try {
    const found = JSON.parse(text) as Partial<StoredTariff> | null;
    return found?.organizationId === organizationId && typeof found.readOn === 'string' && typeof found.tariff?.name === 'string' && typeof found.tariff.enough === 'boolean' ? found as StoredTariff : undefined;
  } catch { return undefined; }
}

export const tariffWarning = ({ name }: Tariff): string => `Der Belegritter braucht Lexware Office in der Version XL. Gebucht ist „${name}“. Damit funktioniert vieles nicht.`;
