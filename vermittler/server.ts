/**
 * Der Vermittler zwischen Handy und Rechner, ein eigenes kleines Programm im Netz und kein Teil der Anwendung.
 * Er liefert dem Handy die Oberfläche aus, unter `/r/` reicht er verschlüsselte Pakete weiter, die er nicht öffnen kann (`src/remote/channel.ts`), und speichert und protokolliert nichts.
 *
 * Ein Raum gehört genau einem Rechner: Sein Name ist der Hashwert eines Geheimnisses, das nur dieser Rechner kennt. So kann sich niemand als der Rechner ausgeben, auch kein gestrichenes Handy.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { isIPv4, isIPv6 } from 'node:net';
import { extname, join, relative, sep } from 'node:path';

export const roomOf = (token: string): string => createHash('sha256').update(token).digest('base64url');

/** Grenzen, damit ein Einzelner den Vermittler nicht für alle verstopft. */
const usual = {
  /** Ein Paket, in Byte. */ packet: 400_000,
  /** Alle Pakete zusammen, die gerade ankommen oder auf ihren Empfänger warten, in Byte. Im Speicher belegen sie ein Mehrfaches davon. */ held: 64_000_000,
  phones: 8, rooms: 5_000,
  /** Alle offenen Ströme zusammen. */ streams: 2_000,
  /** Je Anschluss. Im Mobilfunk teilen sich viele Handys eine Adresse, deshalb großzügig. */ roomsEach: 10, streamsEach: 40, heldEach: 8_000_000,
  /** Alle Verbindungen, auch solche, die nur die Oberfläche laden. */ connections: 4_000,
  /** So lange darf ein Empfänger nichts abnehmen. */ stuckMs: 30_000,
};
export type Limits = typeof usual;
/** Jedes Handy bekommt seine Pakete nacheinander, der Rechner höchstens von jedem Handy eines. */
const waitForPhone = 2;
/** So lange hat ein beendeter Strom, den Rest loszuwerden. */
const farewellMs = 5_000;
const beatMs = 20_000;

const headers = { 'Strict-Transport-Security': 'max-age=31536000', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'" };
const types: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };

interface File { type: string; content: Buffer }

/** Dieselbe Oberfläche wie am Rechner. Am Kennzeichen erkennt sie, dass sie auf dem Handy läuft. Jede Datei liegt genau einmal im Speicher, egal wie viele sie abrufen, und was nicht darin steht, gibt es nicht. */
function readPages(root: string): Map<string, File> {
  const names = readdirSync(root, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name));
  return new Map(names.map((name) => {
    const kind = extname(name), content = readFileSync(name);
    return ['/' + relative(root, name).split(sep).join('/'), { type: types[kind] ?? 'application/octet-stream', content: kind === '.html' ? Buffer.from(content.toString().replace('<html ', '<html data-handy ')) : content }];
  }));
}

function sendPage(res: ServerResponse, file: File | undefined, stuckMs: number): void {
  if (!file) { res.writeHead(404, headers).end(); return; }
  // Auch wer eine Datei nicht abholt, wird getrennt.
  res.setTimeout(stuckMs, () => { res.destroy(); });
  res.writeHead(200, { ...headers, 'Content-Type': file.type, 'Content-Length': file.content.length }).end(file.content);
}

/** Ein offener Strom zu einem Rechner oder Handy. Nach dem Ende schreibt ihn niemand mehr an, und wer nichts abnimmt, wird getrennt. */
class Stream {
  readonly #res: ServerResponse; readonly #beat: NodeJS.Timeout; readonly #stuckMs: number; readonly #released: () => void;
  #stuck: NodeJS.Timeout | undefined; #over = false;
  /** Pakete, die für ihn unterwegs sind. */
  waiting = 0;

  constructor(res: ServerResponse, { beat, stuckMs, released }: { beat: number; stuckMs: number; released: () => void }) {
    this.#res = res; this.#stuckMs = stuckMs; this.#released = released;
    // Jedes wartende Paket hört auf das Ende. Ab zehn hielte Node das für ein Leck und schriebe eine Warnung.
    res.setMaxListeners(32);
    res.writeHead(200, { ...headers, 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no' });
    // Ohne Lebenszeichen trennen Mobilfunk und Router eine stille Verbindung.
    this.#beat = setInterval(() => { if (!res.writableNeedDrain) this.#write(':\n\n'); }, beat);
    res.once('close', () => { this.#finish(); clearTimeout(this.#stuck); });
    this.#write(':\n\n');
  }

  get open(): boolean { return !this.#over; }

  /** Wartet, bis die andere Seite das Paket abnimmt. `false`: Sie ist weg. */
  async send(data: string): Promise<boolean> {
    if (this.#over) return false;
    if (this.#write(`data: ${data}\n\n`)) return true;
    return new Promise((resolve) => {
      const drained = () => { this.#res.off('close', closed); resolve(true); }, closed = () => { this.#res.off('drain', drained); resolve(false); };
      this.#res.once('drain', drained); this.#res.once('close', closed);
    });
  }

  end(): void {
    if (this.#over) return;
    this.#finish();
    this.#res.end();
    const late = setTimeout(() => { this.#res.destroy(); }, farewellMs);
    this.#res.once('close', () => { clearTimeout(late); });
  }

  #write(text: string): boolean {
    if (this.#over) return false;
    if (this.#res.write(text)) return true;
    this.#stuck ??= setTimeout(() => { this.#res.destroy(); }, this.#stuckMs);
    this.#res.once('drain', () => { clearTimeout(this.#stuck); this.#stuck = undefined; });
    return false;
  }

  #finish(): void {
    if (this.#over) return;
    this.#over = true;
    clearInterval(this.#beat);
    this.#released();
  }
}

/** Woran der Vermittler einen Anschluss wiedererkennt, nur im Speicher. Bei IPv6 gehört einem Anschluss das ganze /64. */
export function lineOf(address: string): string {
  const plain = address.replace(/^::ffff:(?=\d+\.)/i, '');
  if (isIPv4(plain)) return plain;
  if (!isIPv6(plain) || plain.includes('%')) return '';
  const [front = '', back] = new URL(`http://[${plain}]`).hostname.slice(1, -1).split('::');
  const left = front ? front.split(':') : [], right = back ? back.split(':') : [];
  return [...left, ...Array.from({ length: back === undefined ? 0 : 8 - left.length - right.length }, () => '0'), ...right].slice(0, 4).join(':');
}

/** Was ein Anschluss gerade belegt. */
interface Line { rooms: number; streams: number; held: number }
interface Room { computer: Stream; phones: Map<string, Stream> }
/** Ein Ereignis für den Rechner: Welches Handy meldet sich, und was schickt es. */
export interface FromPhone { session: string; packet?: string; gone?: true }

export function relay({ assets, beat = beatMs, addressHeader, limits }: { /** Der Ordner mit der gebauten Oberfläche. */ assets?: string; beat?: number; /** In dieser Kopfzeile nennt ein vorgeschalteter Dienst die echte Adresse. Nur setzen, wenn allein er den Vermittler erreicht, denn sonst kann sie jeder fälschen. */ addressHeader?: string; limits?: Partial<Limits> } = {}): Server {
  const max = { ...usual, ...limits }, pages = assets ? readPages(assets) : undefined, rooms = new Map<string, Room>(), lines = new Map<string, Line>();
  let streams = 0, held = 0;

  /** Der Anschluss, von dem die Anfrage kommt. `change` bucht um und vergisst ihn, sobald er nichts mehr belegt. */
  const lineFor = (req: IncomingMessage) => {
    const named = addressHeader ? req.headers[addressHeader.toLowerCase()] : undefined;
    const name = lineOf(typeof named === 'string' ? named : req.socket.remoteAddress ?? ''), used = lines.get(name) ?? { rooms: 0, streams: 0, held: 0 };
    const change = (by: Partial<Line>) => {
      used.rooms += by.rooms ?? 0; used.streams += by.streams ?? 0; used.held += by.held ?? 0;
      streams += by.streams ?? 0; held += by.held ?? 0;
      if (used.streams > 0 || used.held > 0) lines.set(name, used); else lines.delete(name);
    };
    return { used, change };
  };

  /** Öffnet einen Strom, solange noch Platz ist. */
  const open = (req: IncomingMessage, res: ServerResponse, isRoom: boolean): Stream | undefined => {
    const { used, change } = lineFor(req), rooms = isRoom ? 1 : 0;
    if (streams >= max.streams || used.streams >= max.streamsEach || (isRoom && used.rooms >= max.roomsEach)) return undefined;
    change({ rooms, streams: 1 });
    return new Stream(res, { beat, stuckMs: max.stuckMs, released: () => { change({ rooms: -rooms, streams: -1 }); } });
  };

  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const path = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
    if (pages && req.method === 'GET' && !path.startsWith('/r/')) return sendPage(res, pages.get(extname(path) ? path : '/index.html'), max.stuckMs);
    // Wer abgewiesen wird, dessen Rest liest er nicht mehr: `close` beendet die Verbindung nach der Antwort.
    const end = (status: number) => { res.writeHead(status, { ...headers, ...(status >= 400 ? { Connection: 'close' } : {}) }).end(); };
    const [, name, session] = /^\/r\/([\w-]{43})(?:\/([\w-]{22}))?$/.exec(path) ?? [];
    if (!name) return end(404);
    const token = /^Bearer ([\w-]{43})$/.exec(req.headers.authorization ?? '')?.[1];
    const isComputer = token !== undefined && roomOf(token) === name;
    if (token !== undefined && !isComputer) return end(403);
    const room = rooms.get(name);

    if (req.method === 'GET' && !session) {
      if (!isComputer) return end(403);
      if (!room && rooms.size >= max.rooms) return end(503);
      // Meldet sich der Rechner neu, etwa nach dem Aufwachen, gilt die neue Verbindung. Die Handys verbinden sich dann auch neu.
      if (room) { close(room); rooms.delete(name); }
      const computer = open(req, res, true);
      if (!computer) return end(429);
      const mine: Room = { computer, phones: new Map() };
      rooms.set(name, mine);
      res.once('close', () => { close(mine); if (rooms.get(name) === mine) rooms.delete(name); });
      return;
    }
    if (!session) return end(405);
    if (!room) return end(404);
    if (req.method === 'GET') {
      if (room.phones.has(session)) return end(409);
      if (room.phones.size >= max.phones) return end(503);
      const phone = open(req, res, false);
      if (!phone) return end(429);
      room.phones.set(session, phone);
      res.once('close', () => { room.phones.delete(session); void room.computer.send(JSON.stringify({ session, gone: true } satisfies FromPhone)); });
      return;
    }
    const phone = room.phones.get(session);
    if (!phone) return end(404);
    // Weist der Rechner ein Handy ab, soll es das gleich merken.
    if (req.method === 'DELETE' && isComputer) { phone.end(); return end(204); }
    if (req.method !== 'POST') return end(405);

    // Der Platz ist vergeben, bevor das erste Byte gelesen wird. So halten auch viele Absender zugleich nie mehr als die Grenze.
    const to = isComputer ? phone : room.computer, said = req.headers['content-length'], size = said === undefined ? max.packet : Number(said);
    if (size > max.packet) return end(413);
    if (to.waiting >= (isComputer ? waitForPhone : max.phones)) return end(429);
    const { used, change } = lineFor(req);
    if (used.held + size > max.heldEach) return end(429);
    if (held + size > max.held) return end(503);
    to.waiting++; change({ held: size });
    try {
      const packet = await read(req, max.packet);
      if (packet === undefined) return end(413);
      if (!/^[\w-]+$/.test(packet)) return end(400);
      // Geantwortet wird erst, wenn die andere Seite das Paket abnimmt. So bremst ein langsames Handy den Absender.
      end(await to.send(isComputer ? packet : JSON.stringify({ session, packet } satisfies FromPhone)) ? 204 : 404);
    } finally { to.waiting--; change({ held: -size }); }
  };

  const server = createServer((req, res) => {
    // Bricht eine Verbindung ab, betrifft das nur sie. Ohne diese Zeilen beendete ein solcher Fehler den ganzen Dienst.
    req.on('error', () => { res.destroy(); });
    res.on('error', () => { res.destroy(); });
    handle(req, res).catch(() => { res.destroy(); });
  });
  // Gilt nur für das Eintreffen einer Anfrage, nicht für offene Ströme.
  server.requestTimeout = 30_000;
  server.headersTimeout = 15_000;
  server.maxConnections = max.connections;
  return server;
}

function close({ computer, phones }: Room): void {
  computer.end();
  for (const phone of phones.values()) phone.end();
}

/** Hört auf zu lesen, sobald es zu viel ist. */
async function read(req: IncomingMessage, most: number): Promise<string | undefined> {
  const chunks: Buffer[] = [];
  let size = 0;
  return new Promise((resolve, reject) => {
    req.on('data', (chunk: Buffer) => {
      if ((size += chunk.length) <= most) { chunks.push(chunk); return; }
      req.removeAllListeners('data').pause();
      resolve(undefined);
    });
    req.once('end', () => { resolve(Buffer.concat(chunks).toString('latin1')); });
    req.once('close', () => { reject(new Error('Der Absender ist weg.')); });
  });
}

if (import.meta.main) relay({ assets: join(import.meta.dirname, '../app/dist/browser'), ...(process.env.ADRESSZEILE ? { addressHeader: process.env.ADRESSZEILE } : {}) }).listen(Number(process.env.PORT ?? 8080), process.env.HOST ?? '127.0.0.1');
