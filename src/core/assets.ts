/**
 * Die Kategorien, die Lexware Office unter „Anlagevermögen“ führt (am 26.12.2026 über `/posting-categories` im Testkonto gelesen).
 * Ein Beleg darauf ist noch keine Ausgabe. Erst die Anlage, die der Nutzer in Lexware dazu erfasst, wird abgeschrieben.
 */
const names = ['Software', 'Technische Anlagen und Maschinen', 'KFZ', 'Lastkraftwagen', 'Sonstige Transportmittel', 'Werkzeuge', 'Betriebs-und Geschäftsausstattung', 'Ladeneinrichtung', 'Büroeinrichtung', 'Geringwertige Wirtschaftsgüter'];
const bare = (name: string) => name.replace(/[\s-]/g, '').toLowerCase();
const assets = new Set(names.map(bare));

/** Bis 250 € netto ist ein Kauf sofort Ausgabe (Lexware-Hilfe 547908). */
export const tooSmallForAsset = ({ category, grossCents, taxPercent }: { category: string; grossCents: number; taxPercent: number }): boolean => isAsset(category) && Math.round((grossCents * 100) / (100 + taxPercent)) <= 25_000;

export const isAsset = (category: string): boolean => assets.has(bare(category));

/** Zu dieser Buchung muss der Nutzer in Lexware noch die Anlage erfassen. */
export const needsAsset = (share: Parameters<typeof tooSmallForAsset>[0]): boolean => isAsset(share.category) && !tooSmallForAsset(share);
