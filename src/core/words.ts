/** Gezähltes mit dem passenden Wort: „1 Beleg ist“, „3 Belege sind“. */
export const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** Die Begründung im Logbuch. Schlug der Belegritter etwas von sich aus vor, hat der Nutzer dazu nur Ja gesagt. */
export const wishOf = (said: string) => (said ? `Du hast geschrieben: „${said}“` : 'Ich habe es vorgeschlagen, und du hast Ja gesagt.');
/** Ein Vorschlag ohne die Frage am Ende. Nach dem Ja und in einer Liste, unter der schon gefragt wird, hat sie nichts mehr verloren. */
export const unasked = (message: string) => message.replace(/ Stimmt das\?$/, '');
const amounts = (text: string): string[] => text.match(/\d[\d.]*(?:,\d\d)?(?=\s*€)/g) ?? [];
/**
 * Was die KI zu einer Frage schreibt, die der Nutzer schon mit Knöpfen vor sich hat. Stellt sie dieselbe Frage im Text noch einmal, wüsste er nicht, worauf er antwortet.
 * Als Wiederholung gilt ein Satz, der mehrere Beträge aus der Frage aufzählt, samt der Frage am Ende, ein Hinweis auf die Knöpfe und ein bloßes „Soll ich loslegen?“. Alles andere bleibt stehen: Es kann eine Warnung sein oder eine neue Frage.
 */
export function besideQuestion(said: string, question: string): string {
  // „am 21. Dezember“, „e. V.“ und „Nr. 5“ sind kein Satzende.
  const sentences = said.trim().split(/(?<=[.!?])(?<!(?:\d|(?<!\p{L})(?:\p{L}|Nr|Str|St|Co|Inc|Ltd))\.)\s+(?=[\p{Lu}„])/u), known = new Set(amounts(question));
  const repeats = (s: string) => { const named = amounts(s); return named.length > 1 && named.every((a) => known.has(a)); };
  const again = sentences.some(repeats) || /^(?:Soll|Darf) ich (?:(?:jetzt|damit|so|das|es|gleich) )*(?:loslegen|anfangen|beginnen|weitermachen|machen|buchen)\?$/.test(sentences.at(-1)!);
  // Die Knöpfe sieht er selbst.
  const buttons = /„?Ja“? (?:und|oder) „?Nein|\bKn[oö]pfe?n?\b|^Bitte bestätige\b/;
  return sentences.filter((s, i) => !repeats(s) && !buttons.test(s) && !(again && i === sentences.length - 1 && s.endsWith('?'))).join(' ');
}
const bullet = /^\s*(?:[-*•]|\d+[.)])\s+/;
const plain = (text: string) => (text.toLowerCase().match(/[\p{L}\d]+/gu) ?? []).join(' ');
/**
 * Was die KI zu einer Liste schreibt, die der Nutzer eben schon bekam. Zählt sie alle Zeilen noch einmal auf, fällt die Aufzählung samt ihrer Einleitung weg, denn er läse alles doppelt.
 * Nennt sie nur einen Teil oder etwas Neues, ist das ihre Antwort und bleibt stehen.
 */
export function besideList(said: string, list: string[]): string {
  const lines = said.split('\n'), at = lines.flatMap((line, i) => (bullet.test(line) ? [i] : []));
  // „Außerdem: 3 Umsätze …“ am Ende einer Liste gibt sie oft als eigenen Satz wieder.
  const rows = list.filter((row) => !row.startsWith('Außerdem: ')).map(plain), named = at.map((i) => plain(lines[i]!.replace(bullet, '')));
  const same = (a: string, b: string) => a !== '' && b !== '' && (a.includes(b) || b.includes(a));
  if (rows.length < 2 || !rows.every((row) => named.some((n) => same(n, row))) || !named.every((n) => list.some((row) => same(n, plain(row))))) return said;
  const gone = new Set(at);
  let before = at[0]! - 1;
  while (before >= 0 && lines[before]!.trim() === '') before--;
  if (before >= 0 && lines[before]!.trim().endsWith(':')) gone.add(before);
  return lines.filter((_, i) => !gone.has(i)).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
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
  if (/has been closed|Target closed/.test(text)) return 'Lexware ging zu, bevor ich fertig war. Versuch es bitte noch einmal.';
  if (/^(?:page|locator|frame|frameLocator|browser|browserContext|elementHandle|keyboard|mouse|download)\.\w+: /.test(text)) return 'In Lexware ging es nicht weiter. Sieh dort bitte nach und versuch es noch einmal.';
  // In Klammern steht, woran er es merkte. Das hilft beim Suchen im Mitschnitt, dem Nutzer nicht.
  return text.replace(/(sieht anders aus als erwartet) \(.*\)(?=\. Ich habe angehalten)/, '$1');
}

/** Der eine Wert, wenn alle dasselbe sagen. */
export const only = <T>(found: T[]): T | undefined => (new Set(found).size === 1 ? found[0] : undefined);
