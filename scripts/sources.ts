import { sources, referenceTo } from '../src/knowledge/sources.ts';
import { topics, type Topic } from '../src/knowledge/topics.ts';

/** Meldet Quellen, die lange niemand gelesen hat oder die es nicht mehr gibt. Ob noch dasselbe darin steht, muss ein Mensch oder eine Sitzung lesen und danach `read` in `src/knowledge/sources.ts` nachziehen. */
const oldAfterDays = 180;
const usedBy = (id: string) => Object.entries<Topic>(topics).filter(([, t]) => t.sources.includes(id)).map(([name]) => name).join(', ');
let trouble = 0;
for (const [id, { read }] of Object.entries(sources)) {
  const { label, address } = referenceTo(id), days = Math.floor((Date.now() - Date.parse(read)) / 86_400_000), found: string[] = [];
  if (days > oldAfterDays) found.push(`zuletzt vor ${days} Tagen gelesen`);
  if (address) {
    try {
      const { status, url } = await fetch(address, { signal: AbortSignal.timeout(20_000) });
      if (status !== 200) found.push(`antwortet mit ${status}`);
      else if (new URL(url).pathname !== new URL(address).pathname) found.push(`führt jetzt nach ${url}`);
    } catch { found.push('nicht erreichbar'); }
    await new Promise((r) => setTimeout(r, 300));
  }
  if (found.length > 0) { trouble++; console.log(`${label}: ${found.join(', ')}. Benutzt in: ${usedBy(id)}. ${address ?? ''}`); }
}
console.log(`${Object.keys(sources).length} Quellen, ${trouble} davon ansehen.`);
process.exitCode = trouble > 0 ? 1 : 0;
