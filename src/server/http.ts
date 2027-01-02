import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { pressable } from '../core/orders.ts';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize, sep } from 'node:path';
import * as z from 'zod';
import { mealLimits } from '../core/businessMeal.ts';
import type { Chat } from './chat.ts';
import type { Connection } from './connection.ts';
import { maxFileBytes } from '../flow/inbox.ts';
import type { Speech } from '../speech/speech.ts';
import { calmly } from './calmly.ts';
import { Busy, type Live } from './live.ts';
import type { Phones } from './phones.ts';
import { phoneRoutes, type Local } from '../remote/host.ts';
import type { Postbox } from './postbox.ts';
import { cloudIds } from '../agent/providers.ts';
import { tradeNames } from '../knowledge/trades.ts';
import type { AboutStore } from './aboutStore.ts';
import type { Thinker } from './thinker.ts';
import type { LiveEvent, ApiError, Heard, MailSetup, Remark, SpeechState, UiSeen } from './protocol.ts';
import { Refused, type Workbench } from './workbench.ts';
import { explain } from '../core/words.ts';
import { Stopped } from '../lexware/publicApi.ts';

const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.mjs': 'text/javascript; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.vtt': 'text/vtt; charset=utf-8', '.woff2': 'font/woff2', '.woff': 'font/woff',
};
const headers = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; media-src 'self'; connect-src 'self'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store',
};
const maxBody = 10_000;
const maxSeen = 2_000_000;

const confirmation = z.strictObject({ shown: z.string().min(1).max(2000), asPrivate: z.literal(true).optional() });
const answer = z.strictObject({
  answer: z.enum(['book', 'leave']),
  finished: z.literal(true).optional(),
  meal: z.strictObject({ occasion: z.string().trim().min(3).max(mealLimits.occasion), guests: z.string().trim().min(3).max(mealLimits.guests) }).optional(),
});
const sendReceipt = z.strictObject({ agreed: z.literal(true) });
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const words = z.string().trim().min(2).max(80).optional();
const newJob = z.strictObject({ job: z.enum(['loadReading', 'signIn', 'checkTariff', 'checkSubscription', 'uploadReceipts', 'previewReceipts', 'bookReceipts', 'fetchFromBank', 'readTransactions', 'linkTransactions', 'searchMail', 'searchAmazon', 'suggestRules', 'reviewBookings', 'readMonth', 'checkBooks', 'collectBinder', 'exportMonth']), month: month.optional(), binder: z.strictObject({ from: month, to: month, kind: z.enum(['expenses', 'income', 'all']).optional(), category: words, supplier: words }).refine(({ from, to }) => from <= to).optional(), receipt: z.string().min(1).max(60).optional() })
  .refine(({ job, month, receipt, binder }) => ['readMonth', 'exportMonth'].includes(job) === (month !== undefined) && (job === 'collectBinder') === (binder !== undefined) && (job === 'bookReceipts' || receipt === undefined));
const taxShare = z.strictObject({ incomeTaxPercent: z.int().min(0).max(99).nullable() });
/** Ein Schlüssel ist ein einziges Wort. */
const newKey = z.strictObject({ key: z.string().trim().regex(/^[\x21-\x7e]{10,500}$/).optional() });
const newMind = z.strictObject({ provider: z.enum([...cloudIds, 'local']), model: z.string().trim().regex(/^[\w.:/@-]{1,120}$/), key: newKey.shape.key, agreed: z.literal(true) });
const newBusiness = z.strictObject({ trades: z.array(z.enum(tradeNames)).max(tradeNames.length), text: z.string().trim().max(2000) });
/** Vier Termine je Steuer. Eine leere Rate schickt die Oberfläche nicht mit. */
const newTaxes = z.strictObject({ year: z.string().regex(/^20\d\d$/), notice: z.array(z.enum(['income', 'trade'])).max(2).optional(), filer: z.enum(['advisor', 'lexware', 'elster', 'none']).optional(), handoverDay: z.int().min(1).max(28).optional(), rates: z.array(z.strictObject({ tax: z.enum(['income', 'trade']), day: z.iso.date(), cents: z.int().positive().max(1_000_000_000), paid: z.literal(true).optional() })).max(8) }).refine((t) => t.rates.every((r) => r.day.startsWith(t.year)), 'Der Termin liegt nicht in diesem Jahr.');
const newPrompt = z.strictObject({ text: z.string().trim().max(20_000) });
const mode = z.strictObject({ mode: z.enum(['read', 'work']) });
/** Fünf Minuten Ton und etwas Luft: zwei Byte je Messwert, 16.000 in der Sekunde. */
const maxSound = 310 * 16_000 * 2;
/** Die KI richtet der Nutzer vor der Verbindung zu Lexware ein. */
const beforeLexware = new Set(['setup', 'assistant', 'business', 'providers', 'signin']);
const signIn = z.strictObject({ signIn: z.boolean() });
const agree = z.strictObject({ agree: z.url() });
const practice = z.strictObject({ practice: z.boolean() });
const fileIndex = z.coerce.number().int().min(0).max(50);
const fileName = z.string().trim().min(1).max(255);
const pressed = z.strictObject({ press: z.enum(pressable), month: month.optional() });
const cancelling = z.strictObject({ press: z.literal('cancelCash'), entry: z.int().positive() });
const depositing = z.strictObject({ press: z.literal('fromCash'), transaction: z.string().min(1).max(200) });
const releasing = z.strictObject({ press: z.literal('release'), transaction: z.string().min(1).max(200) });
const reopening = z.strictObject({ press: z.literal('reopen'), transaction: z.string().min(1).max(200) });
const ruleTrust = z.strictObject({ autonomous: z.boolean() });
const paypalImport = z.strictObject({ draft: z.string(), account: z.string().min(1).max(200) });
const settled = z.strictObject({ happened: z.boolean() });
const chatAnswer = z.strictObject({ yes: z.boolean(), also: z.boolean().default(false) });
const newPhone = z.object({ number: z.string().regex(/^\d{6}$/) });
const sentFilter = z.object({ before: z.coerce.number().int().positive().optional() });
const chatFilter = z.object({ before: z.coerce.number().int().positive().optional(), search: z.string().trim().max(100).optional() });
const newSentence = z.strictObject({ text: z.string().trim().min(1).max(20_000) });
const newRemark = z.strictObject({ text: z.string().trim().min(1).max(2000), page: z.string().max(200) });
const uiSeen = z.strictObject({ did: z.enum(['text', 'click', 'change', 'problem']), page: z.string().max(200), name: z.string().optional(), value: z.string().optional(), text: z.string().optional() });
const suggestionAnswer = z.strictObject({ accept: z.boolean() });

class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export interface Served { /** Öffnet die Oberfläche und meldet sie an. */ url: string; port: number; /** Fragt den eigenen Server im Namen des Nutzers, für ein gekoppeltes Handy. */ ask: Local; close(): Promise<void> }

/**
 * Liefert Oberfläche und Daten, nur für diesen Rechner. Jede Anfrage braucht das Geheimnis aus der Startadresse.
 * Herkunft und Zieladresse werden geprüft, damit keine fremde Webseite im Browser des Nutzers Belegritter bedient.
 */
export async function serve({ connection, postbox, phones, thinker, workbench: current, chat, about, live, assets, speech, remark, seen, port = 0 }: { speech: Pick<Speech, 'state' | 'load' | 'warm' | 'listen'>; about: () => AboutStore; connection: Pick<Connection, 'ready' | 'left' | 'setup' | 'open' | 'practise' | 'signIn' | 'agree' | 'cancel'>; postbox: Pick<Postbox, 'setup' | 'connect' | 'disconnect'>; /** Der Zugang vom Handy. */ phones?: Pick<Phones, 'setup' | 'pair' | 'confirm' | 'cancel' | 'remove'>; thinker: Pick<Thinker, 'choices' | 'setup' | 'setupFor' | 'signedIn' | 'connect' | 'disconnect' | 'requests' | 'sent' | 'prompt' | 'instruct'>; /** Der Arbeitsplatz, der gerade gilt: der echte oder der Übungsbetrieb. */ workbench: () => Workbench; /** Das Gespräch dazu. */ chat: () => Chat; live: Live; assets: string; /** Nimmt Anmerkungen zum Mitschnitt an, falls einer läuft. */ remark?: (remark: Remark) => void; /** Ebenso, was in der Oberfläche zu sehen ist. */ seen?: (seen: UiSeen) => void; port?: number }): Promise<Served> {
  // Handys fragen mit einem eigenen Geheimnis. Nur daran erkennt der Server, wer fragt, denn alles Übrige an der Anfrage könnte vom Handy kommen.
  const secret = randomBytes(32).toString('base64url'), phoneSecret = randomBytes(32).toString('base64url');
  let origin = '', cookie = '';
  const matches = (given: string | undefined, wanted = secret) => given !== undefined && Buffer.byteLength(given) === wanted.length && timingSafeEqual(Buffer.from(given), Buffer.from(wanted));
  const cookieOf = (req: IncomingMessage) => req.headers.cookie?.split('; ').find((c) => c.startsWith(`${cookie}=`))?.slice(cookie.length + 1);

  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    if (`http://${req.headers.host}` !== origin) throw new HttpError(403, 'Unbekannte Adresse.');
    const url = new URL(req.url ?? '/', origin);
    const method = req.method ?? 'GET';
    if (url.pathname === '/start' && matches(url.searchParams.get('key') ?? undefined)) {
      res.writeHead(303, { ...headers, Location: '/', 'Set-Cookie': `${cookie}=${secret}; HttpOnly; SameSite=Strict; Path=/` }).end();
      return;
    }
    const atComputer = matches(cookieOf(req));
    if (!atComputer && !matches(cookieOf(req), phoneSecret)) throw new HttpError(401, 'Bitte öffne den Belegritter neu.');
    if (method !== 'GET' && req.headers.origin !== origin) throw new HttpError(403, 'Unbekannte Herkunft.');
    if (!atComputer && !url.pathname.startsWith('/api/')) throw new HttpError(403, 'Das geht nur am Rechner.');
    if (!url.pathname.startsWith('/api/')) return method === 'GET' ? sendAsset(req, res, assets, url.pathname) : Promise.reject(new HttpError(405, 'Das geht hier nicht.'));

    const [, , area = '', id, extra] = url.pathname.split('/');
    const json = (body: unknown, status = 200) => { res.writeHead(status, { ...headers, 'Content-Type': 'application/json' }).end(JSON.stringify(body)); };
    const empty = (status = 204) => { res.writeHead(status, headers).end(); };
    const number = () => {
      if (!id || !/^\d{1,15}$/.test(id)) throw new HttpError(404, 'Das gibt es nicht.');
      return Number(id);
    };
    if (extra !== undefined) throw new HttpError(404, 'Das gibt es nicht.');
    // Der Rechner prüft das schon, bevor er für ein Handy fragt. Hier gilt es auch, falls dort einmal etwas fehlt.
    if (!atComputer && !phoneRoutes.includes(`${method} ${area}${id === undefined ? '' : '/:id'}`)) throw new HttpError(403, 'Das geht nur am Rechner.');
    if (remark && method === 'POST' && area === 'remarks' && id === undefined) { remark(newRemark.parse(await body(req))); return empty(201); }
    if (seen && method === 'POST' && area === 'seen' && id === undefined) { seen(uiSeen.parse(await body(req, maxSeen))); return empty(201); }
    if (!connection.ready && !beforeLexware.has(area)) throw new Refused('setup', 'Verbinde den Belegritter zuerst mit Lexware.');
    const route = `${method} ${area}${id === undefined ? '' : id === 'draft' ? '/draft' : '/:id'}`, workbench = current();
    switch (route) {
      case 'GET setup': return json(await connection.setup());
      case 'POST setup': {
        const wish = z.union([practice, signIn, agree, newKey]).parse(await body(req));
        return json(await ('practice' in wish ? connection.practise(wish.practice) : 'signIn' in wish ? (wish.signIn ? connection.signIn() : connection.cancel()) : 'agree' in wish ? connection.agree(wish.agree) : connection.open(wish.key)));
      }
      case 'GET overview': return json(workbench.overview());
      case 'POST subscription': workbench.orderedSubscription(); return empty();
      case 'POST mode': workbench.setMode(mode.parse(await body(req))); return empty();
      case 'GET receipts': return json(workbench.receipts());
      case 'GET documents/:id': {
        const file = url.searchParams.get('file');
        if (file === null) return json(await workbench.viewDocument(id!));
        const { bytes: content, type } = await workbench.documentFile(id!, fileIndex.parse(file));
        res.writeHead(200, { ...headers, 'Content-Type': type, 'Content-Disposition': 'inline' }).end(content);
        return;
      }
      case 'GET inbox': return json(await workbench.inbox());
      case 'POST inbox': return json(await workbench.addToInbox(fileName.parse(url.searchParams.get('name')), await bytes(req, maxFileBytes)), 201);
      case 'POST inbox/:id':
        if (id !== 'folder') throw new HttpError(404, 'Das gibt es nicht.');
        return json(await workbench.moveInbox());
      case 'GET mail': {
        // Mit der Adresse der laufenden Anmeldung kann nur der Rechner etwas anfangen.
        const { url: signInAt, ...known } = postbox.setup;
        return json({ ...known, ...(atComputer && signInAt !== undefined ? { url: signInAt } : {}) } satisfies MailSetup);
      }
      case 'POST mail':
        if (workbench.stage === 'practice') throw new Refused('practice', 'Im Übungsbetrieb gibt es kein Postfach.');
        return json(await postbox.connect());
      case 'DELETE mail': return json(await postbox.disconnect());
      case 'GET phones': return json(phones?.setup ?? { state: 'unavailable' });
      case 'POST phones': return json(await phones?.pair() ?? { state: 'unavailable' });
      case 'POST phones/:id':
        if (id !== 'confirm') throw new HttpError(404, 'Das gibt es nicht.');
        return json(await phones?.confirm(newPhone.parse(await body(req)).number) ?? { state: 'unavailable' });
      case 'DELETE phones': return json(await phones?.cancel() ?? { state: 'unavailable' });
      case 'DELETE phones/:id': return json(await phones?.remove(id!) ?? { state: 'unavailable' });
      case 'GET assistant': return json(thinker.setupFor(about().sensitive));
      case 'GET providers': return json(await thinker.choices(about().sensitive));
      case 'POST assistant': { const { waiting } = await thinker.connect(newMind.parse(await body(req))); return json({ ...thinker.setupFor(about().sensitive), ...(waiting ? { waiting } : {}) }); }
      case 'GET signin': await thinker.signedIn(); return json(thinker.setupFor(about().sensitive));
      case 'DELETE assistant': return json(await thinker.disconnect());
      case 'GET prompt': return json(thinker.prompt);
      case 'POST prompt': return json(thinker.instruct(newPrompt.parse(await body(req, 100_000)).text));
      case 'GET business': return json(about().info);
      case 'POST business': return json(about().tell(newBusiness.parse(await body(req, 20_000))));
      case 'GET taxes': return json(workbench.taxes());
      case 'POST taxes/draft': return json(await workbench.readTaxNotice(await bytes(req, maxFileBytes)));
      case 'POST taxes': return json(workbench.setTaxes(newTaxes.parse(await body(req))));
      case 'GET requests': return json(thinker.requests(sentFilter.parse(Object.fromEntries(url.searchParams)).before));
      case 'GET requests/:id': return json({ text: thinker.sent(number()) });
      case 'GET reports': return json(workbench.reports());
      case 'POST reports': workbench.setTaxShare(taxShare.parse(await body(req)).incomeTaxPercent); return empty();
      case 'GET questions': return json(workbench.questions());
      case 'POST questions/:id': await workbench.answer(number(), answer.parse(await body(req))); chat().answered(number()); return empty();
      case 'POST reading/:id': {
        sendReceipt.parse(await body(req));
        const again = await workbench.readAgain(number());
        // Dieselbe Frage kann auch im Gespräch warten.
        chat().answered(number());
        return json(again);
      }
      case 'GET transactions': return json(workbench.transactions());
      case 'POST transactions/:id': {
        const { shown, asPrivate } = confirmation.parse(await body(req));
        await (asPrivate ? workbench.bookPrivate(id!, shown) : workbench.confirmTransaction(id!, shown));
        return empty();
      }
      case 'POST reminders/:id': await workbench.remind(id!); return empty();
      case 'POST paypal/draft': return json(await workbench.readPaypal(await bytes(req, maxFileBytes)));
      case 'POST paypal': {
        const { draft, account } = paypalImport.parse(await body(req));
        return json(await workbench.importPaypal(draft, account));
      }
      case 'GET rules': return json(workbench.rules());
      case 'POST rules/:id': return json(workbench.trustRule(number(), ruleTrust.parse(await body(req)).autonomous));
      case 'GET suggestions': return json(workbench.suggestions());
      case 'POST suggestions/:id': workbench.answerSuggestion(number(), suggestionAnswer.parse(await body(req)).accept); return empty();
      case 'DELETE rules/:id': workbench.removeRule(number()); return empty();
      case 'GET log': return json(workbench.log());
      case 'POST log/:id': await workbench.settleEntry(number(), settled.parse(await body(req)).happened); return empty();
      case 'POST jobs': {
        const job = newJob.parse(await body(req));
        // Die Antwort ist dann schon unterwegs. Was danach scheitert, steht in der Spalte Live.
        workbench.begin(job).catch((error: unknown) => { live.note('local', explain(error), 'failed'); });
        return empty(202);
      }
      case 'GET speech': return json(speech.state satisfies SpeechState);
      case 'POST speech': {
        const sound = await bytes(req, maxSound);
        if (sound.length % 2 !== 0) throw new HttpError(400, 'Diese Aufnahme verstehe ich nicht.');
        return json({ text: await speech.listen(new Int16Array(sound.buffer, 0, sound.length / 2)) } satisfies Heard);
      }
      case 'POST speech/:id':
        if (id === 'load') await speech.load(); else if (id === 'warm') speech.warm(); else throw new HttpError(404, 'Das gibt es nicht.');
        return empty();
      case 'GET chat': return json(chat().page(chatFilter.parse(Object.fromEntries(url.searchParams))));
      case 'POST chat': {
        const said = z.union([newSentence, pressed, releasing, reopening, depositing, cancelling]).parse(await body(req, 100_000));
        if ('transaction' in said) { if (said.press === 'release') chat().pressRelease(said.transaction); else if (said.press === 'reopen') chat().pressReopen(said.transaction); else chat().pressDeposit(said.transaction); } else if ('entry' in said) chat().pressCash(said.entry); else if ('press' in said) chat().press(said); else chat().say(said.text);
        return empty(201);
      }
      // Bestätigt wird sofort. Hielte jedes Ja seine Verbindung offen, bis es erledigt ist, kämen nach fünf davon auch „Stopp“ und „Weiter“ nicht mehr an: Mehr öffnet der Browser nicht.
      case 'POST chat/:id': { const { yes, also } = chatAnswer.parse(await body(req)); const rest = chat().accept(number(), yes, also); void rest().catch((error: unknown) => { live.note('local', explain(error), 'failed'); }); return empty(); }
      case 'GET notes': return json(chat().notes());
      case 'GET followUps': return json(chat().followUps.list());
      case 'DELETE followUps/:id': chat().followUps.remove(number()); return empty();
      case 'DELETE notes/:id': chat().removeNote(number()); return empty();
      case 'POST pause': chat().halt(); return empty();
      case 'POST resume': chat().resume(); return empty();
      case 'POST stop': { const work = url.searchParams.get('work'); if (work === null) chat().discard(); else live.stop(z.coerce.number().int().positive().parse(work)); return empty(); }
      case 'GET events': return atComputer ? events(req, res, live, { pictures: true }) : events(req, res, live, { until: connection.left });
      default: throw new HttpError(404, 'Das gibt es nicht. Öffne den Belegritter bitte neu.');
    }
  };

  const server = createServer((req, res) => {
    handle(req, res).catch((error: unknown) => {
      const [status, code, message] = error instanceof HttpError ? [error.status, 'request', error.message]
        : error instanceof Busy ? [409, 'busy', error.message]
        : error instanceof Stopped ? [409, 'stopped', 'Angehalten. Geändert habe ich nichts.']
        : error instanceof Refused ? [409, error.code, error.message]
        : error instanceof z.ZodError ? [400, 'input', 'Diese Eingabe verstehe ich nicht.']
        : [500, 'failed', explain(error)];
      if (res.headersSent) return res.destroy();
      res.writeHead(status, { ...headers, 'Content-Type': 'application/json' }).end(JSON.stringify({ code, message } satisfies ApiError));
    });
  });
  const listen = (at: number) => new Promise<void>((resolve, reject) => {
    const failed = (error: Error) => { reject(error); };
    server.once('error', failed);
    server.listen(at, '127.0.0.1', () => { server.off('error', failed); resolve(); });
  });
  // Ist der gewünschte Port vergeben oder gesperrt, tut es jeder andere.
  await listen(port).catch((error: unknown) => (port ? listen(0) : Promise.reject(error)));
  const actual = (server.address() as AddressInfo).port;
  origin = `http://127.0.0.1:${actual}`;
  // Cookies gelten für alle Ports eines Rechners. Mit dem Port im Namen stören sich zwei laufende Belegritter nicht.
  cookie = `belegritter-${actual}`;
  return {
    url: `${origin}/start?key=${secret}`, port: actual,
    ask: ({ method, path, type, body, signal }) => fetch(new URL(path, origin), { method, signal, redirect: 'error', headers: { Cookie: `${cookie}=${phoneSecret}`, Origin: origin, ...(type ? { 'Content-Type': type } : {}) }, ...(body ? { body } : {}) }),
    close: () => new Promise((resolve) => { server.close(() => resolve()); server.closeAllConnections(); }),
  };
}

async function bytes(req: IncomingMessage, max: number): Promise<Uint8Array<ArrayBuffer>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    // Bräche er mitten im Empfang ab, sähe der Nutzer nur eine getrennte Verbindung und nicht den Grund.
    if (size <= max) chunks.push(chunk);
  }
  if (size > max) throw new HttpError(413, max === maxFileBytes ? 'Die Datei ist größer als 5 MB. Mehr nimmt Lexware nicht an.' : 'Das ist zu lang.');
  return new Uint8Array(Buffer.concat(chunks));
}

async function body(req: IncomingMessage, max = maxBody): Promise<unknown> {
  const content = Buffer.from(await bytes(req, max));
  try { return JSON.parse(content.toString('utf8')); } catch { throw new HttpError(400, 'Diese Eingabe verstehe ich nicht.'); }
}

/** Bilder vom Lexware-Fenster bleiben am Rechner: Darin stehen auch Zugangsdaten, etwa ein neuer Schlüssel oder eine TAN. Ein Handy sieht nur die Schritte in Worten und nur, solange `until` nicht eintritt. */
function events(req: IncomingMessage, res: ServerResponse, live: Live, { pictures = false, until }: { pictures?: boolean; until?: AbortSignal }): void {
  res.writeHead(200, { ...headers, 'Content-Type': 'text/event-stream' });
  const write = (event: LiveEvent) => { res.write(`data: ${JSON.stringify(event)}\n\n`); };
  const calm = pictures ? undefined : calmly(write);
  const stop = live.subscribe((event) => {
    // Kommt die Oberfläche nicht hinterher, fallen Bilder aus. Alles andere kommt immer an.
    if (event.type === 'frame' && (!pictures || res.writableNeedDrain)) return;
    if (calm) calm.send(event); else write(event);
  });
  const end = () => { stop(); calm?.end(); res.end(); };
  until?.addEventListener('abort', end, { once: true });
  req.once('close', () => { stop(); calm?.end(); until?.removeEventListener('abort', end); });
}

async function sendAsset(req: IncomingMessage, res: ServerResponse, root: string, path: string): Promise<void> {
  let name: string;
  try { name = normalize(decodeURIComponent(path)); } catch { throw new HttpError(404, 'Das gibt es nicht.'); }
  // Seiten der Oberfläche haben keine Dateiendung. Welche gemeint ist, entscheidet die Oberfläche selbst.
  const file = join(root, extname(name) ? name : 'index.html');
  if (!file.startsWith(root + sep) || file.includes('\0')) throw new HttpError(404, 'Das gibt es nicht.');
  const content = await readFile(file).catch(() => { throw new HttpError(404, extname(name) ? 'Das gibt es nicht.' : 'Die Oberfläche ist noch nicht gebaut. „npm run app:bauen“ holt das nach.'); });
  const own = { ...headers, 'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Accept-Ranges': 'bytes' };
  // Safari holt Filme nur stückweise. Anderes als ein einzelnes Stück muss ein Server nicht verstehen, dann kommt alles.
  const [, from = '', to = ''] = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '') ?? [], size = content.length;
  if (from === '' && to === '') { res.writeHead(200, { ...own, 'Content-Length': size }).end(content); return; }
  const start = from === '' ? Math.max(0, size - Number(to)) : Number(from), end = from === '' || to === '' ? size - 1 : Math.min(Number(to), size - 1);
  if (start > end) { res.writeHead(416, { ...own, 'Content-Range': `bytes */${size}` }).end(); return; }
  res.writeHead(206, { ...own, 'Content-Length': end - start + 1, 'Content-Range': `bytes ${start}-${end}/${size}` }).end(content.subarray(start, end + 1));
}
