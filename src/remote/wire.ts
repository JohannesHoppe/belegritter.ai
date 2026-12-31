/** Was Handy und Rechner sich schicken. Beide Seiten benutzen diese Datei, darum importiert sie nichts. */

/** Der Anfang, noch unverschlüsselt: nur öffentliche Schlüssel. Danach ist jedes Paket verschlüsselt. */
export interface Hello { own: string; fresh: string; /** Dieses Handy koppelt sich gerade mit dem Geheimnis aus dem QR-Code. */ pairing?: true; /** Die App auf dem Startbildschirm übernimmt die Kopplung des Browsers, der ihr den Code mitgegeben hat. */ moving?: true }
export interface HelloBack { fresh: string; /** Fehlt sie, ist es die erste. */ version?: number | undefined }

/** Beide Seiten müssen dieselbe Sprache sprechen, denn das Handy bekommt eine neue Oberfläche oft früher als der Rechner. Eins höher, sobald eine Seite die andere nicht mehr versteht, ob durch diese Datei, die erlaubten Wege oder `protocol.ts`. */
export const version = 2;

/** Das erste verschlüsselte Paket des Handys. Lässt es sich öffnen, kennt es das Geheimnis oder ist schon gekoppelt. */
export interface Name { name: string }

/** Eine Anfrage wie im Browser. Große Inhalte kommen in Teilen. */
export type ToComputer = { id: number; method: string; path: string; type?: string; body?: string; more?: true } | { id: number; body: string; more?: true } | { id: number; cancel: true };
/** Die Antwort darauf, ebenfalls in Teilen. Ein Ereignisstrom endet erst, wenn eine Seite ihn schließt. */
export type ToPhone = { ready: true } | { id: number; status: number; type?: string } | { id: number; body: string } | { id: number; end: true };

/** So lange kann der Nutzer am Rechner bestätigen, dass beide Geräte dieselbe Zahl zeigen. */
export const confirmMs = 2 * 60_000;

/** So viel Inhalt passt in ein Paket. Verschlüsselt und als Text bleibt es unter der Grenze des Vermittlers. */
export const partBytes = 128 * 1024;

/** Mehr als ein Paket samt Umschlag wartet nie auf sein Ende. Ohne Grenze könnte ein bösartiger Vermittler den Speicher füllen. */
const maxRest = 1_000_000;

/** Zerlegt einen Strom in seine Ereignisse. Der Rest eines angefangenen kommt mit dem nächsten Stück. */
export function eventReader(): (chunk: string) => string[] {
  let rest = '';
  return (chunk) => {
    const parts = (rest + chunk).split('\n\n');
    rest = parts.pop() ?? '';
    if (rest.length > maxRest) throw new Error('Der Vermittler schickt zu viel auf einmal.');
    return parts.filter((p) => p.startsWith('data: ')).map((p) => p.slice(6));
  };
}
