/** Was Handy und Rechner sich schicken. Beide Seiten benutzen diese Datei, darum importiert sie nichts. */

/** Der Anfang, noch unverschlüsselt: nur öffentliche Schlüssel. Danach ist jedes Paket verschlüsselt. */
export interface Hello { own: string; fresh: string; /** Dieses Handy koppelt sich gerade mit dem Geheimnis aus dem QR-Code. */ pairing?: true }
export interface HelloBack { fresh: string }

/** Das erste verschlüsselte Paket des Handys. Lässt es sich öffnen, ist das Handy das richtige. */
export interface Name { name: string }

/** Eine Anfrage wie im Browser. Große Inhalte kommen in Teilen. */
export type ToComputer = { id: number; method: string; path: string; type?: string; body?: string; more?: true } | { id: number; body: string; more?: true } | { id: number; cancel: true };
/** Die Antwort darauf, ebenfalls in Teilen. Ein Ereignisstrom endet erst, wenn eine Seite ihn schließt. */
export type ToPhone = { ready: true } | { id: number; status: number; type?: string } | { id: number; body: string } | { id: number; end: true };

/** So viel Inhalt passt in ein Paket. Verschlüsselt und als Text bleibt es unter der Grenze des Vermittlers. */
export const partBytes = 128 * 1024;

/** Zerlegt einen Strom in seine Ereignisse. Der Rest eines angefangenen kommt mit dem nächsten Stück. */
export function eventReader(): (chunk: string) => string[] {
  let rest = '';
  return (chunk) => {
    const parts = (rest + chunk).split('\n\n');
    rest = parts.pop() ?? '';
    return parts.filter((p) => p.startsWith('data: ')).map((p) => p.slice(6));
  };
}
