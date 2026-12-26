/** Die Preisliste von Anthropic in Dollar je Million Token (https://platform.claude.com/docs/en/about-claude/pricing, gelesen am 26.12.2026). */
const prices: Record<string, Price> = {
  'claude-sonnet-5-6': { input: 2, written: 2.5, read: 0.1, output: 10 },
  'claude-opus-5-6': { input: 4, written: 5, read: 0.2, output: 20 },
};
interface Price { input: number; written: number; read: number; output: number }
/** Ein Modell ohne bekannten Preis zählt so viel wie das teuerste der Liste. Das Tageslimit greift dann eher zu früh als zu spät. */
const unknown: Price = { input: 10, written: 12.5, read: 1, output: 50 };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const count = (value: unknown) => (typeof value === 'number' ? value : 0);

/** Was eine Antwort gekostet hat, in millionstel Dollar. */
export function costOf(model: string, answered: unknown): number {
  const usage = isObject(answered) && isObject(answered.usage) ? answered.usage : {}, price = prices[model] ?? unknown;
  return Math.round(count(usage.input_tokens) * price.input + count(usage.cache_creation_input_tokens) * price.written + count(usage.cache_read_input_tokens) * price.read + count(usage.output_tokens) * price.output);
}

function readable(part: unknown): string {
  if (typeof part === 'string') return part;
  if (Array.isArray(part)) return part.map(readable).filter(Boolean).join('\n');
  if (!isObject(part)) return '';
  switch (part.type) {
    case 'text': return String(part.text);
    case 'document': return 'Die Datei des Belegs, ganz und unverändert.';
    case 'tool_use': return `Benutzt „${String(part.name)}“: ${JSON.stringify(part.input)}`;
    case 'tool_result': return `Ergebnis: ${readable(part.content)}`;
    // Das hat das Modell selbst geschrieben. Es geht unverändert zurück und enthält zum großen Teil eine Prüfsumme.
    case 'thinking': case 'redacted_thinking': return 'Seine eigenen Gedanken von eben.';
    default: return JSON.stringify(part);
  }
}

/** Die Nachrichten einer Anfrage, wie ein Mensch sie liest. Anleitung und Werkzeuge sind jedes Mal gleich und enthalten nichts vom Nutzer. */
export const messagesIn = (asked: unknown): string[] => (isObject(asked) && Array.isArray(asked.messages) ? asked.messages.map((m: unknown) => (isObject(m) ? `${m.role === 'assistant' ? 'Assistent' : 'Du und Belegritter'}: ${readable(m.content)}` : readable(m))) : []);

/** Jeder Schritt schickt alles Bisherige noch einmal mit. Im Protokoll steht nur, was dazukam. */
export function newSince(before: string[], now: string[]): string {
  let same = 0;
  while (same < before.length && before[same] === now[same]) same++;
  // Fing etwas anderes an, steht alles da.
  if (same < before.length) same = 0;
  return `${same > 0 ? `Noch einmal ${same === 1 ? 'die Nachricht' : `die ${same} Nachrichten`} von eben, dazu:\n\n` : ''}${now.slice(same).join('\n\n')}`;
}
