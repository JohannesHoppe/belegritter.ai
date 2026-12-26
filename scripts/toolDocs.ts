import { readFile, writeFile } from 'node:fs/promises';
import { z } from 'zod';
import { guides } from '../src/agent/guides.ts';
import { tools, type Effect } from '../src/agent/tools.ts';

/** Schreibt `docs/werkzeuge.md` aus dem Werkzeugkatalog. In der CI ändert es nichts, sondern meldet, wenn die Datei nicht zum Code passt. */
const file = new URL('../docs/werkzeuge.md', import.meta.url);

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

if (import.meta.main) {
  const now = describeTools(), before = await readFile(file, 'utf8').catch(() => '');
  if (now !== before) {
    if (process.env['CI']) { console.error('docs/werkzeuge.md passt nicht zu src/agent/tools.ts und src/agent/guides.ts. Führ npm run werkzeuge aus und nimm die Datei in den Commit auf.'); process.exit(1); }
    await writeFile(file, now);
    console.log('docs/werkzeuge.md ist aktualisiert.');
  }
}
