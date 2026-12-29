/**
 * Der Vermittler zwischen Handy und Rechner, ein eigenes kleines Programm im Netz und kein Teil der Anwendung.
 * Er liefert dem Handy die Oberfläche aus, unter `/r/` reicht er verschlüsselte Pakete weiter, die er nicht öffnen kann (`src/remote/channel.ts`), und speichert und protokolliert nichts.
 *
 * Ein Raum gehört genau einem Rechner: Sein Name ist der Hashwert eines Geheimnisses, das nur dieser Rechner kennt. So kann sich niemand als der Rechner ausgeben, auch kein gestrichenes Handy.
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, join, sep } from 'node:path';

export const roomOf = (token: string): string => createHash('sha256').update(token).digest('base64url');

/** Grenzen, damit ein Einzelner den Vermittler nicht für alle verstopft. */
const maxPacket = 400_000, maxPhones = 8, maxRooms = 5_000;
const beatMs = 20_000;

const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'" };
const types: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };

/** Dieselbe Oberfläche wie am Rechner. Am Kennzeichen erkennt sie, dass sie auf dem Handy läuft. */
async function sendPage(res: ServerResponse, root: string, path: string): Promise<void> {
  const file = join(root, extname(path) ? path : 'index.html');
  // Alle Dateien der Oberfläche heißen schlicht. `new URL` hat `..` schon aufgelöst.
  const content = /^\/[\w./-]*$/.test(path) && file.startsWith(root + sep) ? await readFile(file).catch(() => undefined) : undefined;
  if (!content) { res.writeHead(404, headers).end(); return; }
  res.writeHead(200, { ...headers, 'Content-Type': types[extname(file)] ?? 'application/octet-stream' }).end(extname(file) === '.html' ? content.toString().replace('<html ', '<html data-handy ') : content);
}

interface Room { computer: ServerResponse; phones: Map<string, ServerResponse> }
/** Ein Ereignis für den Rechner: Welches Handy meldet sich, und was schickt es. */
export interface FromPhone { session: string; packet?: string; gone?: true }

export function relay({ assets, beat = beatMs }: { /** Der Ordner mit der gebauten Oberfläche. */ assets?: string; beat?: number } = {}): Server {
  const rooms = new Map<string, Room>();
  const tell = (room: Room, event: FromPhone) => write(room.computer, JSON.stringify(event));

  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const path = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
    if (assets && req.method === 'GET' && !path.startsWith('/r/')) return sendPage(res, assets, path);
    const end = (status: number) => { res.writeHead(status, headers).end(); };
    const stream = () => {
      res.writeHead(200, { ...headers, 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no' });
      res.write(':\n\n');
      // Ohne Lebenszeichen trennen Mobilfunk und Router eine stille Verbindung.
      const timer = setInterval(() => res.write(':\n\n'), beat);
      res.once('close', () => { clearInterval(timer); });
    };
    const [, name, session] = /^\/r\/([\w-]{43})(?:\/([\w-]{22}))?$/.exec(path) ?? [];
    if (!name) return end(404);
    const token = /^Bearer ([\w-]{43})$/.exec(req.headers.authorization ?? '')?.[1];
    const isComputer = token !== undefined && roomOf(token) === name;
    if (token !== undefined && !isComputer) return end(403);
    const room = rooms.get(name);

    if (req.method === 'GET' && !session) {
      if (!isComputer) return end(403);
      if (!room && rooms.size >= maxRooms) return end(503);
      // Meldet sich der Rechner neu, etwa nach dem Aufwachen, gilt die neue Verbindung. Die Handys verbinden sich dann auch neu.
      if (room) close(room);
      const mine: Room = { computer: res, phones: new Map() };
      rooms.set(name, mine);
      stream();
      res.once('close', () => { close(mine); if (rooms.get(name) === mine) rooms.delete(name); });
      return;
    }
    if (!session) return end(405);
    if (!room) return end(404);
    if (req.method === 'GET') {
      if (room.phones.has(session)) return end(409);
      if (room.phones.size >= maxPhones) return end(503);
      room.phones.set(session, res);
      stream();
      res.once('close', () => { room.phones.delete(session); if (!room.computer.destroyed) void tell(room, { session, gone: true }); });
      return;
    }
    const phone = room.phones.get(session);
    if (!phone) return end(404);
    // Weist der Rechner ein Handy ab, soll es das gleich merken.
    if (req.method === 'DELETE' && isComputer) { phone.end(); return end(204); }
    if (req.method !== 'POST') return end(405);
    const packet = await read(req);
    if (packet === undefined) return end(413);
    if (!/^[\w-]+$/.test(packet)) return end(400);
    // Geantwortet wird erst, wenn die andere Seite das Paket abnimmt. So bremst ein langsames Handy den Absender und nicht den Speicher hier.
    await (isComputer ? write(phone, packet) : tell(room, { session, packet }));
    end(204);
  };

  return createServer((req, res) => { handle(req, res).catch(() => { res.destroy(); }); });
}

function close({ computer, phones }: Room): void {
  computer.end();
  for (const phone of phones.values()) phone.end();
}

function write(res: ServerResponse, data: string): Promise<void> {
  if (res.destroyed) return Promise.resolve();
  if (res.write(`data: ${data}\n\n`)) return Promise.resolve();
  return new Promise((resolve) => {
    const go = () => { res.off('drain', go); res.off('close', go); resolve(); };
    res.once('drain', go); res.once('close', go);
  });
}

async function read(req: IncomingMessage): Promise<string | undefined> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) { size += chunk.length; if (size <= maxPacket) chunks.push(chunk); }
  return size > maxPacket ? undefined : Buffer.concat(chunks).toString('latin1');
}

if (import.meta.main) relay({ assets: join(import.meta.dirname, '../app/dist/browser') }).listen(Number(process.env.PORT ?? 8080), process.env.HOST ?? '127.0.0.1');
