import { lookup } from 'node:dns/promises';
import { BlockList, isIPv6 } from 'node:net';
import { siteIn } from '../core/imprint.ts';

const patience = 15_000, maxBytes = 3_000_000, maxHops = 5;
const imprintWords = /impressum|imprint|anbieterkennzeichnung|legal-?notice/i;

/** Nur öffentliche Webseiten. Sonst ließe sich über eine Weiterleitung etwas im Netz des Nutzers aufrufen, etwa sein Router. */
function mayOpen({ protocol, hostname, port, username }: URL): boolean {
  return /^https?:$/.test(protocol) && !port && !username && /\.(?:xn--[a-z\d-]+|[a-z]{2,})$/.test(hostname) && !/\.(?:local|localhost|localdomain|internal|intranet|lan|home|corp|box|arpa)$/.test(hostname);
}
/** Adressen im Netz des Nutzers und auf seinem Rechner. */
const inside = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['224.0.0.0', 3]] as const) inside.addSubnet(net, bits, 'ipv4');
// Die letzten beiden verpacken eine IPv4-Adresse, die ebenso im Haus liegen kann. `::ffff:…` erkennt Node selbst als IPv4.
for (const [net, bits] of [['::', 127], ['fc00::', 7], ['fe80::', 10], ['fec0::', 10], ['ff00::', 8], ['64:ff9b::', 96], ['2002::', 16]] as const) inside.addSubnet(net, bits, 'ipv6');
export type AddressesOf = (hostname: string) => Promise<string[]>;
const addressesOf: AddressesOf = async (hostname) => (await lookup(hostname, { all: true })).map((a) => a.address);
/** Auch ein öffentlich klingender Name kann ins eigene Netz zeigen, etwa auf den Router. */
const isPublic = async (hostname: string, of: AddressesOf): Promise<boolean> => { const found = await of(hostname); return found.length > 0 && !found.some((a) => inside.check(a, isIPv6(a) ? 'ipv6' : 'ipv4')); };
const bare = ({ hostname }: URL) => hostname.replace(/^www\./, '');
/** Auch `impressum.firma.de` gehört zu `firma.de`. */
const related = (a: URL, b: URL) => bare(a) === bare(b) || bare(a).endsWith(`.${bare(b)}`) || bare(b).endsWith(`.${bare(a)}`);

interface Loaded { url: URL; html: string }

/** Ruft eine Seite ab, ohne Browser: Kein Skript der Seite läuft, und es gibt keine Cookies, auch nicht die der Anmeldung bei Lexware. */
async function load(start: URL, get: typeof fetch, of: AddressesOf): Promise<Loaded | undefined> {
  const signal = AbortSignal.timeout(patience);
  let url = start;
  for (let hop = 0; hop < maxHops; hop++) {
    if (!mayOpen(url) || !await isPublic(url.hostname, of)) return undefined;
    const response = await get(url, { redirect: 'manual', signal, headers: { accept: 'text/html', 'accept-language': 'de' } }), next = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && next) { await response.body?.cancel(); url = new URL(next, url); continue; }
    const type = response.headers.get('content-type') ?? '';
    if (!response.ok || !/html/i.test(type)) { await response.body?.cancel(); return undefined; }
    const parts: Uint8Array[] = [];
    let size = 0;
    for await (const part of response.body ?? []) {
      parts.push(part);
      if ((size += part.length) > maxBytes) break;
    }
    const bytes = Buffer.concat(parts), named = /charset=["']?([\w-]+)/i.exec(type) ?? /charset=["']?([\w-]+)/i.exec(bytes.subarray(0, 2000).toString('latin1'));
    let decoder = new TextDecoder();
    try { decoder = new TextDecoder(named?.[1] ?? 'utf-8'); } catch { /* Einen unbekannten Zeichensatz liest er als UTF-8. */ }
    return { url, html: decoder.decode(bytes) };
  }
  return undefined;
}

const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', eacute: 'é', shy: '', ndash: '–', middot: '·', bull: '•' };
const decode = (text: string) => text.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]{2,8}));/gi, (whole, dec?: string, hex?: string, name?: string) => {
  const code = dec ? Number(dec) : hex ? Number.parseInt(hex, 16) : undefined;
  return code !== undefined ? (code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ') : entities[name!] ?? whole;
}).replaceAll('\u00ad', '');
const inline = /^\/?(?:a|b|i|u|em|strong|span|small|font|abbr|bdi|sup|sub|wbr)$/;

/** Wo ein Tag endet. In Anführungszeichen darf selbst ein „>“ stehen. */
function tagEnd(html: string, from: number): number {
  for (let i = from + 1; i < html.length; i++) {
    const c = html[i]!;
    if (c === '>') return i;
    if ((c === '"' || c === "'") && html[i - 1] === '=') { const close = html.indexOf(c, i + 1); if (close < 0) return html.indexOf('>', i); i = close; }
  }
  return -1;
}

/** Der sichtbare Text, je Absatz eine Zeile, und die Links. Geht den Text einmal durch, auch bei kaputtem HTML. */
function readHtml(html: string): { text: string; links: { href: string; words: string }[] } {
  const links: { href: string; words: string }[] = [];
  let text = '', open: { href: string; from: number } | undefined;
  for (let i = 0; i < html.length;) {
    const next = html.indexOf('<', i);
    text += html.slice(i, next < 0 ? undefined : next).replace(/\s+/g, ' ');
    if (next < 0) break;
    const comment = html.startsWith('<!--', next), end = comment ? html.indexOf('-->', next) : tagEnd(html, next);
    if (end < 0) break;
    i = end + (comment ? 3 : 1);
    if (comment) continue;
    const tag = html.slice(next + 1, end), name = /^\/?[a-z\d]*/i.exec(tag)![0].toLowerCase();
    if (/^(?:script|style|noscript|template|svg)$/.test(name) && !tag.endsWith('/')) {
      const rest = html.indexOf(`</${name}`, i), lower = rest < 0 ? html.indexOf(`</${name.toUpperCase()}`, i) : rest;
      if (lower < 0) break;
      i = lower;
      continue;
    }
    if (name === 'a') { const href = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i.exec(tag); open = { href: decode(href?.[1] ?? href?.[2] ?? href?.[3] ?? ''), from: text.length }; }
    if (name === '/a' && open) { links.push({ href: open.href, words: text.slice(open.from) }); open = undefined; }
    text += inline.test(name) ? ' ' : '\n';
  }
  return { text: decode(text), links };
}

/** Holt den Text des Impressums von der Webseite, die der Nutzer genannt hat. Folgt dafür höchstens einem Link auf derselben Webseite. */
export async function loadImprint(site: string, get: typeof fetch = fetch, of: AddressesOf = addressesOf): Promise<{ text: string; host: string }> {
  const said = siteIn(site), unreachable = new Error(`Die Webseite ${said ?? site} konnte ich nicht öffnen. Sag mir die Anschrift bitte selbst.`);
  if (!said) throw unreachable;
  const open = (url: URL) => load(url, get, of).catch(() => undefined);
  let start: URL;
  try { start = new URL(`https://${said.replace(/^https?:\/\//i, '')}`); } catch { throw unreachable; }
  // Manche kleine Webseite gibt es nur ohne Verschlüsselung.
  const first = await open(start) ?? await open(new URL(start.href.replace(/^https/, 'http')));
  if (!first) throw unreachable;
  const page = readHtml(first.html), done = (text: string) => ({ text, host: bare(first.url) });
  if (imprintWords.test(first.url.pathname)) return done(page.text);
  // „Impressum-Generator“ ist nicht das Impressum.
  const link = page.links.find((l) => /^\s*(?:impressum|imprint)\s*$/i.test(l.words)) ?? page.links.find((l) => imprintWords.test(l.words)) ?? page.links.find((l) => imprintWords.test(l.href));
  let next: URL;
  try { next = new URL(link?.href || '/impressum', first.url); } catch { next = new URL('/impressum', first.url); }
  if (!related(next, first.url)) throw new Error(`Das Impressum von ${bare(first.url)} liegt auf einer anderen Webseite, bei ${bare(next)}. Sieh bitte nach, ob das stimmt, und nenn mir dann diese Adresse.`);
  // Bei Webseiten aus einer einzigen Seite springt der Link nur nach unten.
  if (next.pathname === first.url.pathname && next.search === first.url.search) return done(page.text);
  const imprint = await open(next);
  if (!imprint || !related(imprint.url, first.url)) throw new Error(`Auf ${bare(first.url)} finde ich kein Impressum. Sag mir die Anschrift bitte selbst.`);
  return done(readHtml(imprint.html).text);
}
