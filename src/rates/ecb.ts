import type { Foreign } from '../core/decide.ts';

/**
 * Wert in Euro zum Referenzkurs der Europäischen Zentralbank, am Tag selbst oder am letzten Banktag davor.
 * Er dient nur dem Vergleich: Gebucht wird, was wirklich abging. Die Abfrage nennt der EZB Währung und Tag, sonst nichts.
 * Ohne Kurs, etwa ohne Netz, bleibt der Wert leer, und der Beleg wird nicht zugeordnet.
 */
export async function inEuro({ currency, cents }: Foreign, date: string, load: typeof fetch = fetch): Promise<number | undefined> {
  if (!/^[A-Z]{3}$/.test(currency) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined;
  // Zehn Tage reichen über jede Reihe von Feiertagen.
  const from = new Date(Date.parse(date) - 10 * 86_400_000).toISOString().slice(0, 10);
  // Die erste Verbindung scheitert gelegentlich, die zweite gelingt dann.
  const get = () => load(`https://data-api.ecb.europa.eu/service/data/EXR/D.${currency}.EUR.SP00.A?startPeriod=${from}&endPeriod=${date}&format=csvdata`, { signal: AbortSignal.timeout(10_000) });
  try {
    const response = await get().catch(get);
    if (!response.ok) return undefined;
    const [header, ...rows] = (await response.text()).trim().split(/\r?\n/).map((l) => l.split(','));
    const [day, value] = [header!.indexOf('TIME_PERIOD'), header!.indexOf('OBS_VALUE')];
    if (day < 0 || value < 0) return undefined;
    const latest = rows.filter((r) => Number(r[value]) > 0).sort((a, b) => a[day]!.localeCompare(b[day]!)).at(-1);
    return latest ? Math.round(cents / Number(latest[value])) : undefined;
  } catch {
    return undefined;
  }
}
