import type { LanguageModelMiddleware } from 'ai';

type Call = Parameters<NonNullable<LanguageModelMiddleware['wrapGenerate']>>[0];
/** Was an ein Modell geht, in der Form, die bei allen Anbietern gleich ist. */
export type Asked = Call['params']['prompt'];
type Used = Awaited<ReturnType<Call['doGenerate']>>['usage'];
/** In Dollar je Million Token: Eingabe, Zwischenspeichern, Lesen aus dem Zwischenspeicher, Ausgabe. */
interface Rates { input: number; written: number; read: number; output: number }
/** Manche Modelle kosten mehr, sobald eine Anfrage lang ist. Der höhere Preis gilt dann für die ganze Anfrage, auch für Zwischengespeichertes. */
export interface Price extends Rates { long?: Rates & { over: number } }
/** Ein Modell ohne bekannten Preis zählt mehr als das teuerste, das zur Wahl steht. Die Notbremse greift dann eher zu früh als zu spät. */
const unknown: Price = { input: 10, written: 25, read: 1, output: 50 };

/** Was eine Antwort gekostet hat, in millionstel Dollar. */
export function costOf(price: Price = unknown, { inputTokens: { total, noCache, cacheRead = 0, cacheWrite = 0 }, outputTokens }: Used): number {
  const fresh = noCache ?? Math.max(0, (total ?? 0) - cacheRead - cacheWrite), { long } = price;
  const { input, written, read, output } = long && fresh + cacheRead + cacheWrite > long.over ? long : price;
  return Math.round(fresh * input + cacheWrite * written + cacheRead * read + (outputTokens.total ?? 0) * output);
}

type Part = Exclude<Asked[number]['content'], string>[number];
function readable(part: Part): string {
  switch (part.type) {
    case 'text': return part.text;
    case 'file': return 'Die Datei des Belegs, ganz und unverändert.';
    case 'tool-call': return `Benutzt „${part.toolName}“: ${JSON.stringify(part.input)}`;
    case 'tool-result': return `Ergebnis: ${'value' in part.output ? typeof part.output.value === 'string' ? part.output.value : JSON.stringify(part.output.value) : 'keines'}`;
    // Das hat das Modell selbst geschrieben. Es geht unverändert zurück und enthält zum großen Teil eine Prüfsumme.
    case 'reasoning': return 'Seine eigenen Gedanken von eben.';
    default: return JSON.stringify(part);
  }
}

/** Danach stehen in der Anleitung die Angaben zum Betrieb. Alles davor ist jedes Mal gleich und enthält nichts vom Nutzer. */
export const aboutBusiness = '\n\nÜber den Betrieb:\n';
/** Die Nachrichten einer Anfrage, wie ein Mensch sie liest. */
export const messagesIn = (asked: Asked): string[] => asked.flatMap((m) => (m.role === 'system' ? m.content.split(aboutBusiness).slice(1).map((about) => `Über deinen Betrieb: ${about}`) : [`${m.role === 'assistant' ? 'Assistent' : 'Du und der Belegritter'}: ${m.content.map(readable).filter(Boolean).join('\n')}`]));

/** Aus `beleg_weiterfuehren` wird „Beleg weiterführen“. Ein „ue“ nach e, a oder q ist kein Umlaut, etwa in „Steuer“. */
export const inWords = (tool: string) => tool.replace(/_/g, ' ').replace(/(?<![aeq])ue/g, 'ü').replace(/ae/g, 'ä').replace(/oe/g, 'ö').replace(/^./, (c) => c.toUpperCase());

/** Worum es bei einer Anfrage ging, in einer Zeile. `sent` ist der Wortlaut aus dem Protokoll. */
export function gistOf(sent: string): string {
  const last = sent.split(/^(?:Assistent|Du und der Belegritter): /m).at(-1)!.trim(), used = [...sent.matchAll(/Benutzt „([^“]+)“/g)].at(-1)?.[1];
  if (last.startsWith('Ergebnis: ')) return used ? `Ergebnis: ${inWords(used)}` : 'Ergebnis eines Werkzeugs';
  if (last.startsWith('(Hinweis vom Belegritter')) return 'Hinweis vom Belegritter, wie es weitergeht';
  const line = last.replace(/\s+/g, ' ');
  return line.length > 90 ? `${line.slice(0, 89).trimEnd()}…` : line;
}

/** Aus `preisJeEinheit` wird „Preis je Einheit“. */
const spoken = (key: string) => key.replace(/_/g, ' ').replace(/(?<=[a-zäöüß])[A-ZÄÖÜ][a-zäöüß]*/g, (word) => ` ${word.length <= 3 ? word.toLowerCase() : word}`).replace(/^./, (c) => c.toUpperCase());

/** Angaben an ein Werkzeug und seine Ergebnisse als eingerückte Zeilen. Leere Felder entfallen, sie sagen nichts. */
function lines(value: unknown, depth = 0): string[] {
  const indent = '  '.repeat(depth);
  if (value === null || value === undefined || value === '') return [];
  if (typeof value !== 'object') return [`${indent}${typeof value === 'boolean' ? (value ? 'ja' : 'nein') : String(value).replace(/\n/g, `\n${indent}`)}`];
  // Der Strich trennt mehrere Posten mit je mehreren Angaben.
  if (Array.isArray(value)) return value.flatMap((v: unknown) => value.length > 1 && typeof v === 'object' ? lines(v, depth + 1).map((l, i) => (i === 0 ? `${indent}- ${l.trimStart()}` : l)) : lines(v, depth));
  return Object.entries(value).flatMap(([key, v]) => {
    const inner = lines(v, depth + 1);
    return inner.length === 0 ? [] : typeof v === 'object' || inner.length > 1 ? [`${indent}${spoken(key)}:`, ...inner] : [`${indent}${spoken(key)}: ${inner[0]!.trim()}`];
  });
}

/** Der Wortlaut aus dem Protokoll zum Lesen. Gespeichert bleibt er, wie er hinausging. */
export const legible = (sent: string): string => sent.replace(/^((?:(?:Assistent|Du und der Belegritter): )?(?:Benutzt „[^“]+“|Ergebnis): )([{[].*)$/gm, (all, start: string, data: string) => {
  try {
    const read = JSON.parse(data) as { ergebnis?: unknown }, only = Object.keys(read).length === 1 && 'ergebnis' in read;
    const said = lines(only ? read.ergebnis : read);
    return said.length > 0 ? `${start.trimEnd()}\n${said.join('\n')}` : `${start}keine Angaben`;
  } catch {
    // Kein Datensatz, sondern Text, der so anfängt.
    return all;
  }
});

/** Jeder Schritt schickt alles Bisherige noch einmal mit. Im Protokoll steht nur, was dazukam. */
export function newSince(before: string[], now: string[]): string {
  let same = 0;
  while (same < before.length && before[same] === now[same]) same++;
  // Fing etwas anderes an, steht alles da.
  if (same < before.length) same = 0;
  return `${same > 0 ? `Noch einmal ${same === 1 ? 'die Nachricht' : `die ${same} Nachrichten`} von eben, dazu:\n\n` : ''}${now.slice(same).join('\n\n')}`;
}

/** Das Gespräch passt nicht mehr in das Gedächtnis der KI. */
export class TooLong extends Error {}
/** Der Anbieter hat auch nach mehreren Versuchen nicht geantwortet. Später kann es gehen. */
export class NoAnswer extends Error {}
/** Heute ist so viel verbraucht, dass wohl etwas außer Kontrolle ist. Bis der Nutzer Ja sagt, geht nichts mehr hinaus. */
export class LimitReached extends Error {}
