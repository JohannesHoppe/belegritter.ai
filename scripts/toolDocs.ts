import { readFile, writeFile } from 'node:fs/promises';
import { z } from 'zod';
import { guides } from '../src/agent/guides.ts';
import { tools, type Effect } from '../src/agent/tools.ts';
import { addressOf, topics, type Topic } from '../src/knowledge/topics.ts';
import { trades, type Trade } from '../src/knowledge/trades.ts';

/** Schreibt `docs/werkzeuge.md` und `docs/wissen.md` aus dem Code. In der CI ändert es nichts, sondern meldet, wenn eine Datei nicht dazu passt. */

interface Schema { type?: string | string[]; format?: string; pattern?: string; enum?: unknown[]; description?: string; properties?: Record<string, Schema>; items?: Schema; anyOf?: Schema[]; minimum?: number; maximum?: number; exclusiveMinimum?: number; exclusiveMaximum?: number; minLength?: number; maxLength?: number }

const effects: Record<Effect, string> = { antwortet: 'Antwortet nur der KI, ändert nichts', zeigt: 'Zeigt dem Nutzer etwas, ändert in Lexware nichts', fragt: 'Fragt den Nutzer, bevor sich etwas ändert', merkt: 'Hält etwas auf diesem Rechner fest' };
const plainTypes: Record<string, string> = { string: 'Text', number: 'Zahl', integer: 'ganze Zahl', boolean: 'ja oder nein', object: 'Felder' };

function typeOf(s: Schema): string {
  if (Array.isArray(s.type)) return s.type.map((type) => typeOf({ ...s, type })).join(' oder ');
  if (s.type === 'null') return '`null`';
  if (s.anyOf) return s.anyOf.map(typeOf).join(' oder ');
  if (s.enum) return s.enum.map((v) => `\`${String(v)}\``).join(', ');
  if (s.type === 'array') return `Liste: ${typeOf(s.items ?? {})}`;
  if (s.format === 'date') return 'Tag, `JJJJ-MM-TT`';
  // Zod gibt zu jeder ganzen Zahl die größte sichere an. Das sagt niemandem etwas.
  const limit = (n?: number) => (n === undefined || Math.abs(n) === Number.MAX_SAFE_INTEGER ? undefined : n);
  const limits = [limit(s.minimum) !== undefined && `ab ${s.minimum}`, limit(s.exclusiveMinimum) !== undefined && `über ${s.exclusiveMinimum}`, limit(s.maximum) !== undefined && `bis ${s.maximum}`, limit(s.exclusiveMaximum) !== undefined && `unter ${s.exclusiveMaximum}`, s.minLength && 'nicht leer', s.maxLength && `höchstens ${s.maxLength} Zeichen`].filter(Boolean);
  return `${plainTypes[s.type ?? ''] ?? 'beliebig'}${limits.length > 0 ? `, ${limits.join(', ')}` : ''}`;
}

/** Eine Zeile je Feld. Felder in Feldern stehen mit Punkt dahinter. */
const rows = (properties: Record<string, Schema>, before = ''): string[] => Object.entries(properties).flatMap(([name, s]) => {
  const inner = s.items?.properties ?? s.properties;
  return [`| \`${before}${name}\` | ${typeOf(s)} | ${s.description ?? ''} |`, ...(inner ? rows(inner, `${before}${name}${s.items ? '[]' : ''}.`) : [])];
});

export function describeTools(): string {
  const parts = Object.entries(tools).map(([name, { effect, description, fields }]) => {
    const { properties = {} } = z.toJSONSchema(fields) as Schema, lines = rows(properties);
    return [`## ${name}`, description, `**Wirkung:** ${effects[effect]}.`, lines.length > 0 ? ['| Feld | Art | Bedeutung |', '|---|---|---|', ...lines].join('\n') : 'Ohne Felder.'].join('\n\n');
  });
  return `${['<!-- Entsteht aus src/agent/tools.ts und src/agent/guides.ts mit npm run werkzeuge. Nicht von Hand ändern. -->', '# Werkzeuge des Assistenten', `Diese ${parts.length} Werkzeuge kann die KI im Gespräch benutzen. Dieselben Beschreibungen und Felder bekommt sie als JSON-Schema mit jeder Anfrage. Was etwas ändert, zeigt der Belegritter vorher und wartet auf das Ja des Nutzers, gleich was die KI will.`, '## Anleitungen', 'So nimmt die KI die Werkzeuge in der richtigen Reihenfolge. Auch das bekommt sie mit jeder Anfrage.', guides.map((g) => `- **Wenn ${g.when}:** ${g.then[0]!.toUpperCase()}${g.then.slice(1)}`).join('\n'), ...parts].join('\n\n')}\n`;
}

/** `docs/wissen.md`: was der Assistent über Betriebsarten und Themen weiß, mit den Quellen. */
export function describeKnowledge(): string {
  const about = Object.entries<Trade>(trades).map(([id, t]) => `### ${t.name}\n\n${t.everyday}\n\n**Darauf achtet er:** ${t.watch}\n\n**Themen dazu:** ${t.topics.map((name) => `[${topics[name].title}](#${name})`).join(', ')}. Kennung: \`${id}\`.`);
  const known = Object.entries<Topic>(topics).map(([id, t]) => `<a id="${id}"></a>\n\n### ${t.title}\n\n${t.text}\n\nLexware-Hilfe: ${t.sources.map((s) => `[${s.slice(0, s.indexOf('-'))}](${addressOf(s)})`).join(', ')}`);
  return `${['<!-- Entsteht aus src/knowledge/ mit npm run werkzeuge. Nicht von Hand ändern. -->', '# Was der Assistent über Betriebe weiß', 'Beim Einrichten sagt der Nutzer, was er macht. Zu den gewählten Betriebsarten bekommt der Assistent den passenden Abschnitt mit jeder Nachricht. Themen schlägt er mit dem Werkzeug `nachschlagen` nach, wenn es darum geht. Das Wissen verbessert nur seine Vorschläge und Rückfragen: Gebucht wird nach einer Regel oder nach einem Ja.', '## Betriebsarten', ...about, '## Themen', 'Jede Aussage steht in der genannten Seite der Lexware-Hilfe, gelesen am 26.12.2026.', ...known].join('\n\n')}\n`;
}

if (import.meta.main) {
  for (const [name, now] of [['werkzeuge', describeTools()], ['wissen', describeKnowledge()]] as const) {
    const file = new URL(`../docs/${name}.md`, import.meta.url), before = await readFile(file, 'utf8').catch(() => '');
    if (now === before) continue;
    if (process.env['CI']) { console.error(`docs/${name}.md passt nicht zum Code. Führ npm run werkzeuge aus und nimm die Datei in den Commit auf.`); process.exit(1); }
    await writeFile(file, now);
    console.log(`docs/${name}.md ist aktualisiert.`);
  }
}
