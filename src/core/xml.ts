/** Ein Element ohne das Kürzel seines Namensraums, denn das wählt jedes Programm anders. */
export interface Element { name: string; attributes: Record<string, string>; children: Element[]; text: string }

const maxDepth = 60;
const named: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const unescape = (text: string) => text.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(\w{1,8}));/gi, (_, decimal?: string, hex?: string, name?: string) => {
  if (name !== undefined) return Object.hasOwn(named, name) ? named[name]! : fail();
  const code = decimal ? Number(decimal) : parseInt(hex!, 16);
  return code <= 0x10ffff ? String.fromCodePoint(code) : fail();
});
const local = (name: string) => name.slice(name.indexOf(':') + 1);
const fail = (): never => { throw new Error('Die Rechnungsdaten sind beschädigt.'); };

/**
 * Liest das erste Element eines XML-Textes. Belege kommen von Fremden: Eigene Entitäten und Verweise nach außen gibt es hier nicht, und was nicht wohlgeformt ist, wird abgelehnt statt gedeutet.
 */
export function parseXml(xml: string): Element {
  const open: Element[] = [];
  let at = 0;
  const skipTo = (end: string) => { const i = xml.indexOf(end, at); if (i < 0) fail(); const from = at; at = i + end.length; return xml.slice(from, i); };
  for (;;) {
    const start = xml.indexOf('<', at);
    if (start < 0) return fail();
    const parent = open.at(-1);
    if (parent) parent.text += unescape(xml.slice(at, start));
    at = start;
    if (xml.startsWith('<!--', at)) { at += 4; skipTo('-->'); continue; }
    if (xml.startsWith('<![CDATA[', at)) { at += 9; const text = skipTo(']]>'); if (!parent) fail(); else parent.text += text; continue; }
    if (xml.startsWith('<?', at)) { skipTo('?>'); continue; }
    if (xml.startsWith('<!', at)) fail();
    at++;
    if (xml[at] === '/') {
      at++;
      const name = skipTo('>').trim();
      const closed = open.pop();
      if (!closed || closed.name !== local(name)) return fail();
      if (open.length === 0) return closed;
      continue;
    }
    const tag = /[^\s/>=<]+/y;
    tag.lastIndex = at;
    const name = tag.exec(xml)?.[0] ?? fail();
    at = tag.lastIndex;
    const element: Element = { name: local(name), attributes: {}, children: [], text: '' };
    const attribute = /\s+([^\s/>=<]+)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/y;
    for (;;) {
      attribute.lastIndex = at;
      const m = attribute.exec(xml);
      if (!m) break;
      element.attributes[m[1]!] = unescape(m[2] ?? m[3] ?? '');
      at = attribute.lastIndex;
    }
    const end = /\s*(\/?)>/y;
    end.lastIndex = at;
    const closing = end.exec(xml) ?? fail();
    at = end.lastIndex;
    parent?.children.push(element);
    if (closing[1]) { if (!parent) return element; } else if (open.push(element) > maxDepth) fail();
  }
}

/** Alle Elemente unter einem Pfad wie `Party/PartyName/Name`. */
export function all(from: Element | undefined, path: string): Element[] {
  return path.split('/').reduce<Element[]>((found, name) => found.flatMap((e) => e.children.filter((c) => c.name === name)), from ? [from] : []);
}

/** Der Text des ersten Elements unter diesem Pfad, ohne überflüssige Leerzeichen. */
export function textAt(from: Element | undefined, path: string): string | undefined {
  return all(from, path)[0]?.text.replace(/\s+/g, ' ').trim() || undefined;
}
