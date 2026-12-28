/** Gezähltes mit dem passenden Wort: „1 Beleg ist“, „3 Belege sind“. */
export const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** Die Begründung im Logbuch. Schlug der Belegritter etwas von sich aus vor, hat der Nutzer dazu nur Ja gesagt. */
export const wishOf = (said: string) => (said ? `Du hast geschrieben: „${said}“` : 'Ich habe es vorgeschlagen, und du hast Ja gesagt.');
/** Ein Vorschlag ohne die Frage am Ende. Nach dem Ja und in einer Liste, unter der schon gefragt wird, hat sie nichts mehr verloren. */
export const unasked = (message: string) => message.replace(/ Stimmt das\?$/, '');
/** Dasselbe im Satz, mit ausgeschriebener Eins: „Ein Beleg ist“, „3 Belege sind“. */
export const oneOrMany = (n: number, one: string, many: string) => (n === 1 ? one : `${n} ${many}`);
/** Für zwei sagt niemand „Alle 2“. */
export const allOf = (n: number) => (n === 2 ? 'Beide' : `Alle ${n}`);

const offline = 'Ich erreiche Lexware gerade nicht. Prüfe deine Internetverbindung und versuch es noch einmal.';

const full = 'Auf deinem Rechner ist kein Platz mehr, deshalb kann ich nichts festhalten. Mach bitte Speicherplatz frei und versuch es noch einmal. Bis dahin ändere ich in Lexware nichts mehr.';

/** Die Verbindung fehlte oder brach ab. Auch ein Ergebnis im Logbuch lässt sich so erkennen, dort steht derselbe Satz. */
export const isOffline = (error: unknown): boolean => (typeof error === 'string' ? error : explain(error)).includes(offline);

/** Das Fenster ist zu. */
export const isClosed = (error: unknown): boolean => error instanceof Error && /has been closed|Target closed/.test(error.message);

/** Ein Fehler in einem Satz für den Nutzer. Der Browser meldet seine auf Englisch und mit Einzelheiten der Seite, die niemandem weiterhelfen. */
export function explain(error: unknown): string {
  const text = (error instanceof Error ? error.message : String(error)).split('\n')[0]!;
  if (/net::ERR_|fetch failed/.test(text) || (error instanceof DOMException && error.name === 'TimeoutError')) return offline;
  if (/^ENOSPC|database or disk is full/.test(text)) return full;
  if (/has been closed|Target closed/.test(text)) return 'Das Lexware-Fenster ging zu, bevor ich fertig war. Versuch es bitte noch einmal.';
  if (/^(?:page|locator|frame|frameLocator|browser|browserContext|elementHandle|keyboard|mouse|download)\.\w+: /.test(text)) return 'Im Lexware-Fenster ging es nicht weiter. Sieh dort bitte nach und versuch es noch einmal.';
  // In Klammern steht, woran er es merkte. Das hilft beim Suchen im Mitschnitt, dem Nutzer nicht.
  return text.replace(/(sieht anders aus als erwartet) \(.*\)(?=\. Ich habe angehalten)/, '$1');
}
