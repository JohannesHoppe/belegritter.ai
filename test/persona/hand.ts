/**
 * Ein Handgriff in der Sitzung einer Persona:
 * `node test/persona/hand.ts <Ordner> sieh | warte | klick "Beschriftung" [Nr.] | tippe "Feld" "Text" [Nr.] | taste Enter | datei Pfad[,Pfad] | breite 390`
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Wish } from './hands.ts';

const [folder = '', what = 'sieh', ...rest] = process.argv.slice(2);
const { port } = JSON.parse(await readFile(join(folder, 'sitzung.json'), 'utf8')) as { port: number };
const number = (text: string | undefined) => (text === undefined ? {} : { nth: Number(text) });
const [first = '', second = '', third] = rest;
const wish = (what === 'sieh' || what === 'warte' ? { do: what } : what === 'tippe' ? { do: what, what: first, text: second, ...number(third) } : { do: what, what: first, ...number(rest[1]) }) as Wish;
console.log(await (await fetch(`http://127.0.0.1:${port}`, { method: 'POST', body: JSON.stringify(wish) })).text());
