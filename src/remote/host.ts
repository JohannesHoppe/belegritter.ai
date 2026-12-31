import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { Channel, newPair, randomText, toBytes, toText, type Pair } from './channel.ts';
import { isPushService, newPushKey, sendPush, type PushAddress, type PushKey } from './push.ts';
import { confirmMs, eventReader, partBytes, version, type Hello, type HelloBack, type Name, type ToComputer, type ToPhone } from './wire.ts';

export interface PairedPhone { /** Der öffentliche Schlüssel des Handys. */ shared: string; name: string; since: string; /** Dorthin gehen Benachrichtigungen, solange der Nutzer sie am Handy eingeschaltet hat. */ push?: PushAddress }
/** Was der Rechner für den Zugang vom Handy aufbewahrt, verschlüsselt mit den Mitteln des Betriebssystems. */
export interface PhoneAccess { /** Weist den Rechner beim Vermittler aus. */ token: string; /** Sein dauerhafter Schlüssel, geheimer und öffentlicher Teil. */ secret: string; shared: string; phones: PairedPhone[]; /** Der Ausweis beim Push-Dienst. Entsteht, wenn ein Handy zum ersten Mal danach fragt. */ push?: PushKey }

export async function newPhoneAccess(): Promise<PhoneAccess> {
  const pair = await newPair(true);
  return { token: randomText(), secret: toText(new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey))), shared: pair.shared, phones: [] };
}
export const roomOf = (token: string): string => createHash('sha256').update(token).digest('base64url');

/** Der QR-Code gilt für ein Handy und nur kurz. */
const pairingMs = 5 * 60_000, maxTries = 5;
/** Reicht auch dem, der zum ersten Mal etwas auf den Startbildschirm legt. */
const movingMs = 30 * 60_000;
/** Ein Handy schickt seinen Namen sofort nach der Begrüßung. Wer länger braucht, wartet auf etwas anderes. */
const nameMs = 10_000;
const maxUpload = 6_000_000, maxRequests = 32, maxSessions = 16;

/** Was vom Handy aus geht. Alles andere bleibt am Rechner, vor allem Schlüssel, die Wahl der KI und das Umschalten auf Arbeiten. */
export const phoneRoutes = [
  ...['setup', 'overview', 'receipts', 'documents/:id', 'inbox', 'mail', 'assistant', 'business', 'reports', 'questions', 'transactions', 'rules', 'suggestions', 'log', 'speech', 'chat', 'notes', 'followUps', 'events'].map((path) => `GET ${path}`),
  ...['chat', 'chat/:id', 'questions/:id', 'suggestions/:id', 'reading/:id', 'reminders/:id', 'log/:id', 'transactions/:id', 'rules/:id', 'inbox', 'speech', 'speech/:id', 'jobs', 'pause', 'resume', 'stop'].map((path) => `POST ${path}`),
  // Regeln ändert der Nutzer auch im Gespräch, deshalb gehen sie hier ebenso.
  ...['notes/:id', 'followUps/:id', 'rules/:id'].map((path) => `DELETE ${path}`),
];
/** Der Pfad, wie ihn der eigene Server bekommt: genau der geprüfte, nicht der vom Handy geschickte. */
export function phonePath(method: string, path: string): string | undefined {
  if (!URL.canParse(path, 'http://127.0.0.1')) return undefined;
  const { pathname, search, origin } = new URL(path, 'http://127.0.0.1');
  // Ein verschlüsselter Schrägstrich könnte beim Server ein anderer Pfad werden.
  if (origin !== 'http://127.0.0.1' || /%(2f|5c)/i.test(pathname)) return undefined;
  const [, area, id, ...more] = pathname.slice(1).split('/');
  return pathname.startsWith('/api/') && id !== '' && more.length === 0 && phoneRoutes.includes(`${method} ${area}${id === undefined ? '' : '/:id'}`) ? pathname + search : undefined;
}

/** Eine Anfrage des Handys an den eigenen Server auf diesem Rechner. */
export type Local = (request: { method: string; path: string; type?: string; body?: Uint8Array<ArrayBuffer>; signal: AbortSignal }) => Promise<Response>;

interface Pairing { secret: string; until: number; tries: number }
/** Ein gekoppeltes Handy zieht vom Browser auf den Startbildschirm um. `from` ist sein bisheriger Schlüssel. */
interface Moving extends Pairing { from: string }
interface Session { /** Das Handy zeigt den Belegritter gerade nicht an, etwa weil es gesperrt ist. */ hidden?: boolean; channel?: Channel; phone?: PairedPhone; /** Der QR-Code, mit dem es sich koppeln will. */ pairing?: Pairing; moving?: Moving; /** Läuft ab, wenn es sich nicht rechtzeitig ausweist. */ late: NodeJS.Timeout; /** Wer sich ausweisen will, ehe das erste Paket aufgeht. */ claims?: Hello; requests: Map<number, { abort: AbortController; head?: Extract<ToComputer, { method: string }>; parts: Uint8Array[]; size: number }>; /** Pakete gehen nacheinander hinaus. */ sending: Promise<unknown>; turn: Promise<unknown> }

export interface HostTools { relay: string; /** Nur Tests stellen hier einen Push-Dienst nach. */ push?: { fetch: typeof fetch }; access: PhoneAccess; /** Ein Handy kommt dazu. `saved` läuft, sobald `next` gespeichert ist, sonst gilt `before` weiter. */ keep: (next: () => PhoneAccess, saved: () => void, before: () => PhoneAccess) => Promise<void>; /** Ein Handy ist entfernt, `rest` liefert den Stand ohne es. */ forget: (rest: () => PhoneAccess) => void; local: Local; changed?: () => void; today: () => string; fetch?: typeof fetch; retryMs?: number; version?: number | undefined; nameMs?: number; confirmMs?: number }

/** Hält am Rechner die Verbindung zum Vermittler und beantwortet, was gekoppelte Handys fragen. */
export class PhoneHost {
  readonly #tools: HostTools; readonly #room: string; readonly #end = new AbortController();
  #access: PhoneAccess; #own: Promise<Pair>;
  #pairing: Pairing | undefined;
  #moving: Moving | undefined;
  /** Das eine Handy, das auf die Bestätigung des Nutzers wartet. */
  #asking: { id: string; session: Session; name: string } | undefined;
  /** So viele bestätigte Handys werden gerade gespeichert. */
  #joining = 0;
  #sessions = new Map<string, Session>();
  #online = false;
  #again = new AbortController();

  constructor(tools: HostTools) {
    this.#tools = tools; this.#access = tools.access; this.#room = roomOf(tools.access.token);
    const { secret, shared } = tools.access;
    this.#own = crypto.subtle.importKey('pkcs8', toBytes(secret), { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']).then((privateKey) => ({ privateKey, shared }));
  }

  get online(): boolean { return this.#online; }
  /** Es ist noch ein Handy da, oder eines kommt gerade dazu. */
  get needed(): boolean { return this.#access.phones.length > 0 || this.#joining > 0 || !!this.#asking; }
  get phones(): (PairedPhone & { connected: boolean })[] { return this.#access.phones.map((p) => ({ ...p, connected: [...this.#sessions.values()].some((s) => s.phone?.shared === p.shared) })); }

  /** Wer gerade auf die Bestätigung wartet, mit der Zahl, die auch das Handy zeigt. */
  get asking(): { name: string; number: string } | undefined { return this.#asking && { name: this.#asking.name, number: this.#asking.session.channel!.number }; }

  /** Der hintere Teil der Adresse für den QR-Code. Ein neuer macht den vorigen ungültig. */
  pair(): string {
    const secret = randomText();
    this.cancel();
    this.#pairing = { secret, until: Date.now() + pairingMs, tries: 0 };
    return `${this.#room}.${this.#access.shared}.${secret}`;
  }

  /** Der Nutzer hat die Zahlen verglichen. `number` ist die, die er dabei gesehen hat. */
  async confirm(number: string): Promise<void> {
    const asking = this.#asking;
    if (!asking || asking.session.channel!.number !== number) throw new Error('Dieses Handy wartet nicht mehr.');
    this.#asking = undefined;
    const { id, session, name } = asking, shared = session.claims!.own;
    const phone = { shared, name, since: this.#tools.today() };
    await this.#join(id, session, phone, (phones) => [...phones.filter((p) => p.shared !== shared), phone]);
  }

  /** Erst gespeichert, dann gültig. Sonst käme ein Handy herein, obwohl der Nutzer einen Fehler sieht. */
  async #join(id: string, session: Session, phone: PairedPhone, add: (phones: PairedPhone[]) => PairedPhone[]): Promise<void> {
    const joined = () => ({ ...this.#access, phones: add(this.#access.phones) });
    this.#joining++;
    try { await this.#tools.keep(joined, () => { this.#access = joined(); }, () => this.#access); } catch (error) { this.#drop(id); throw error; } finally { this.#joining--; }
    if (this.#access.phones.includes(phone)) this.#welcome(id, session, phone); else this.#drop(id);
  }

  /** Der Code, mit dem die App auf dem Startbildschirm die Kopplung dieses Handys übernimmt. Er kommt nur über dessen eigene verschlüsselte Leitung, deshalb fragt der Rechner nicht noch einmal. */
  #move(from: string): string {
    const secret = randomText();
    this.#moving = { secret, from, until: Date.now() + movingMs, tries: 0 };
    return `${this.#room}.${this.#access.shared}.${secret}.umzug`;
  }

  /** Verwirft den QR-Code und jedes Handy, das noch nicht bestätigt ist. */
  cancel(): void { this.#pairing = undefined; this.#dropPairing(); }

  #dropPairing(): void { for (const [id, session] of this.#sessions) if (session.pairing && !session.phone) this.#drop(id); }

  /** Entfernt ein Handy. Es ist sofort draußen, das Speichern läuft daneben. */
  remove(shared: string): void {
    if (!this.#access.phones.some((p) => p.shared === shared)) return;
    this.#access = { ...this.#access, phones: this.#access.phones.filter((p) => p.shared !== shared) };
    for (const [id, session] of this.#sessions) if (session.phone?.shared === shared) this.#drop(id);
    this.#tools.forget(() => this.#access);
    this.#tools.changed?.();
  }

  /** Benachrichtigt jedes Handy, das es will und den Belegritter gerade nicht zeigt. `false`: Bei keinem kam es an, obwohl es sollte. */
  async notify(message: string): Promise<boolean> {
    const { push: key, phones } = this.#access;
    if (!key) return true;
    const how = await Promise.all(phones.map(async ({ shared, push }) => {
      if (!push || [...this.#sessions.values()].some((s) => s.phone?.shared === shared && !s.hidden)) return undefined;
      const how = await sendPush(message, push, key, this.#tools.push);
      if (how === 'gone') await this.#setPush(shared, undefined, push);
      return how;
    }));
    return how.includes('sent') || !how.includes('failed');
  }

  /** `only`: Hat das Handy inzwischen eine neue Adresse genannt, bleibt sie. */
  #setPush(shared: string, push: PushAddress | undefined, only?: PushAddress): Promise<void> {
    const next = () => ({ ...this.#access, phones: this.#access.phones.map((phone) => {
      if (phone.shared !== shared || (only && phone.push?.endpoint !== only.endpoint)) return phone;
      const { push: _, ...rest } = phone;
      return push ? { ...rest, push } : rest;
    }) });
    return this.#keep(next);
  }

  #keep(next: () => PhoneAccess): Promise<void> { return this.#tools.keep(next, () => { this.#access = next(); }, () => this.#access); }

  /** Was nur zwischen diesem Handy und der Leitung zu klären ist und den Server nichts angeht. */
  async #settle(session: Session, method: string, path: string, body: Uint8Array<ArrayBuffer>): Promise<{ status: number; body?: object } | undefined> {
    const shared = session.phone!.shared;
    if (path === '/api/visible' && method === 'POST') { session.hidden = new TextDecoder().decode(body) === 'false'; return { status: 204 }; }
    if (path === '/api/move' && method === 'POST') return { status: 200, body: { code: this.#move(shared) } };
    if (path !== '/api/push') return undefined;
    if (method === 'GET') {
      if (!this.#access.push) { const push = await newPushKey(); await this.#keep(() => ({ ...this.#access, push: this.#access.push ?? push })); }
      return { status: 200, body: { key: this.#access.push!.shared, endpoint: this.#access.phones.find((p) => p.shared === shared)?.push?.endpoint } };
    }
    if (method === 'DELETE') { await this.#setPush(shared, undefined); return { status: 204 }; }
    const { endpoint, p256dh, auth } = JSON.parse(new TextDecoder().decode(body)) as Partial<PushAddress>;
    if (method !== 'POST' || typeof endpoint !== 'string' || endpoint.length > 2000 || !isPushService(endpoint) || !/^[\w-]{87}$/.test(p256dh ?? '') || !/^[\w-]{22}$/.test(auth ?? '')) return { status: 400, body: { code: 'push', message: 'Über diesen Browser kann ich dich nicht benachrichtigen.' } };
    await this.#setPush(shared, { endpoint, p256dh: p256dh!, auth: auth! });
    return { status: 204 };
  }

  /** Bleibt verbunden, bis `close` kommt. */
  async run(): Promise<void> {
    const { signal } = this.#end;
    for (let wait = this.#tools.retryMs ?? 1000; !signal.aborted;) {
      const since = Date.now(), again = this.#again = new AbortController(), either = AbortSignal.any([signal, again.signal]);
      await this.#listen(either).catch(() => undefined);
      this.#show(false);
      for (const id of this.#sessions.keys()) this.#drop(id);
      if (Date.now() - since > 60_000) wait = this.#tools.retryMs ?? 1000;
      await sleep(wait, undefined, { signal: either }).catch(() => undefined);
      if (again.signal.aborted) { wait = this.#tools.retryMs ?? 1000; continue; }
      wait = Math.min(wait * 2, 60_000);
    }
  }

  /** Verbindet sofort neu, statt auf das Ende der alten Verbindung zu warten. */
  reconnect(): void { this.#again.abort(); }

  close(): void {
    this.#end.abort();
    for (const id of this.#sessions.keys()) this.#drop(id);
  }

  #show(online: boolean): void { if (this.#online !== online) { this.#online = online; this.#tools.changed?.(); } }

  async #listen(signal: AbortSignal): Promise<void> {
    // Kommt länger kein Lebenszeichen, ist die Verbindung tot, auch wenn sie noch offen aussieht.
    const silent = new AbortController();
    let timer = setTimeout(() => { silent.abort(); }, 60_000);
    try {
      const answer = await this.#fetch('', { signal: AbortSignal.any([signal, silent.signal]) });
      if (!answer.ok || !answer.body) throw new Error(`Der Vermittler antwortet mit ${answer.status}.`);
      this.#show(true);
      const events = eventReader(), text = new TextDecoder();
      for await (const chunk of answer.body) {
        clearTimeout(timer);
        timer = setTimeout(() => { silent.abort(); }, 60_000);
        for (const event of events(text.decode(chunk, { stream: true }))) {
          const { session, packet, gone } = JSON.parse(event) as { session: string; packet?: string; gone?: true };
          if (gone) this.#drop(session, false); else if (packet) this.#receive(session, packet);
        }
      }
    } finally { clearTimeout(timer); }
  }

  #fetch(path: string, init: RequestInit = {}): Promise<Response> {
    return (this.#tools.fetch ?? fetch)(new URL(`r/${this.#room}${path}`, this.#tools.relay), { ...init, headers: { Authorization: `Bearer ${this.#access.token}` } });
  }

  /** `tell`: Das Handy soll nicht vergeblich auf eine Antwort warten. */
  #drop(id: string, tell = true): void {
    const session = this.#sessions.get(id);
    if (!session || !this.#sessions.delete(id)) return;
    clearTimeout(session.late);
    if (tell && this.#online) void this.#fetch(`/${id}`, { method: 'DELETE', signal: AbortSignal.timeout(10_000) }).catch(() => undefined);
    for (const { abort } of session.requests.values()) abort.abort();
    const waited = this.#asking?.session === session;
    if (waited) this.#asking = undefined;
    if (session.phone || waited) this.#tools.changed?.();
  }

  #receive(id: string, packet: string): void {
    let session = this.#sessions.get(id);
    if (!session) {
      if (this.#sessions.size >= maxSessions) return;
      this.#sessions.set(id, session = { requests: new Map(), sending: Promise.resolve(), turn: Promise.resolve(), late: setTimeout(() => { this.#drop(id); }, this.#tools.nameMs ?? nameMs) });
    }
    const mine = session;
    // Der Reihe nach, denn das zweite Paket braucht den Kanal, den das erste öffnet. Was nicht stimmt, beendet nur diese Verbindung.
    mine.turn = mine.turn.then(async () => {
      if (this.#sessions.get(id) !== mine) return;
      if (!mine.channel) return this.#greet(id, mine, JSON.parse(Buffer.from(packet, 'base64url').toString()) as Hello);
      const text = await mine.channel.unseal(toBytes(packet));
      // In der Zwischenzeit kann der Nutzer das Handy entfernt haben.
      if (this.#sessions.get(id) !== mine) return;
      if (this.#asking?.session === mine) throw new Error('Erst muss der Nutzer am Rechner bestätigen.');
      if (!mine.phone) return this.#admit(id, mine, JSON.parse(text) as Name);
      this.#take(id, mine, JSON.parse(text) as ToComputer);
    }).catch(() => { this.#drop(id); });
  }

  async #greet(id: string, session: Session, hello: Hello): Promise<void> {
    const moving = hello.moving ? this.#openMove() : undefined, pairing = hello.pairing && !hello.moving ? this.#open() : undefined, code = moving ?? pairing;
    if (hello.moving || hello.pairing ? !code : !this.#access.phones.some((p) => p.shared === hello.own)) throw new Error('Dieses Handy kenne ich nicht.');
    if (code) code.tries++;
    if (pairing) session.pairing = pairing;
    if (moving) session.moving = moving;
    const fresh = await newPair();
    session.channel = await Channel.open({ side: 'computer', own: await this.#own, fresh, peer: hello, ...(code ? { secret: code.secret } : {}) });
    session.claims = hello;
    await this.#post(id, session, () => Promise.resolve(Buffer.from(JSON.stringify({ fresh: fresh.shared, version: 'version' in this.#tools ? this.#tools.version : version } satisfies HelloBack)).toString('base64url')));
  }

  /** Das Geheimnis aus dem QR-Code, solange es gilt. */
  #open() {
    if (this.#pairing && (Date.now() > this.#pairing.until || this.#pairing.tries >= maxTries)) this.#pairing = undefined;
    return this.#pairing;
  }

  /** Ein Umzug gilt nur, solange das bisherige Handy gekoppelt ist. */
  #openMove() {
    const moving = this.#moving;
    if (moving && (Date.now() > moving.until || moving.tries >= maxTries || !this.#access.phones.some((p) => p.shared === moving.from))) this.#moving = undefined;
    return this.#moving;
  }

  /** Ein gekoppeltes Handy ist sofort dabei. Ein neues wartet, bis der Nutzer am Rechner bestätigt; bis dahin beantwortet der Rechner nichts. */
  async #admit(id: string, session: Session, { name }: Name): Promise<void> {
    const { pairing, moving } = session;
    if (moving) {
      if (this.#openMove() !== moving) throw new Error('Der Umzug gilt nicht mehr.');
      this.#moving = undefined;
      const { name: known, since } = this.#access.phones.find((p) => p.shared === moving.from)!;
      const phone = { shared: session.claims!.own, name: known, since };
      // An seine Stelle, nie dazu: Entfernt der Nutzer es in diesem Augenblick, bleibt auch die App draußen.
      await this.#join(id, session, phone, (phones) => phones.map((p) => p.shared === moving.from ? phone : p));
      for (const [other, one] of this.#sessions) if (one.phone?.shared === moving.from) this.#drop(other);
      return;
    }
    if (!pairing) {
      const phone = this.#access.phones.find((p) => p.shared === session.claims!.own);
      if (!phone) throw new Error('Dieses Handy wurde entfernt.');
      this.#welcome(id, session, phone);
      return;
    }
    // Es muss noch derselbe Code sein, mit dem es angefangen hat, und er gilt nur für das erste Handy.
    if (this.#open() !== pairing) throw new Error('Der QR-Code gilt nicht mehr.');
    this.#pairing = undefined;
    for (const [other, one] of this.#sessions) if (one !== session && one.pairing && !one.phone) this.#drop(other);
    this.#asking = { id, session, name: String(name).replace(/\s+/g, ' ').trim().slice(0, 40) || 'Handy' };
    clearTimeout(session.late);
    session.late = setTimeout(() => { this.#drop(id); }, this.#tools.confirmMs ?? confirmMs);
    this.#tools.changed?.();
  }

  #welcome(id: string, session: Session, phone: PairedPhone): void {
    session.phone = phone;
    clearTimeout(session.late);
    void this.#say(id, session, { ready: true });
    this.#tools.changed?.();
  }

  #take(id: string, session: Session, message: ToComputer): void {
    if ('cancel' in message) { session.requests.get(message.id)?.abort.abort(); return; }
    let request = session.requests.get(message.id);
    if ('method' in message) {
      if (request || session.requests.size >= maxRequests) throw new Error('Zu viele Anfragen.');
      session.requests.set(message.id, request = { abort: new AbortController(), head: message, parts: [], size: 0 });
    }
    if (!request?.head) return;
    if (message.body !== undefined) {
      const part = toBytes(message.body);
      // Zu Großes sammelt er nicht, hört es aber bis zum Ende an, damit die Verbindung für alles andere bleibt.
      if ((request.size += part.length) > maxUpload) request.parts = []; else request.parts.push(part);
    }
    if (message.more) return;
    const { head, parts, abort, size } = request;
    delete request.head;
    const done = () => session.requests.delete(message.id);
    if (size > maxUpload) { void this.#refuse(id, session, message.id, 413, 'Die Datei ist größer als 5 MB. Mehr nimmt Lexware nicht an.').finally(done); return; }
    void this.#answer(id, session, message.id, head, new Uint8Array(Buffer.concat(parts)), abort.signal).finally(done);
  }

  async #refuse(id: string, session: Session, nr: number, status: number, message: string): Promise<void> {
    await this.#say(id, session, { id: nr, status, type: 'application/json' });
    await this.#say(id, session, { id: nr, body: toText(new TextEncoder().encode(JSON.stringify({ code: 'phone', message }))) });
    await this.#say(id, session, { id: nr, end: true });
  }

  async #answer(id: string, session: Session, nr: number, { method, path, type }: Extract<ToComputer, { method: string }>, body: Uint8Array<ArrayBuffer>, signal: AbortSignal): Promise<void> {
    const say = (message: ToPhone) => this.#say(id, session, message);
    try {
      const settled = await this.#settle(session, method, path, body);
      if (settled) {
        await say({ id: nr, status: settled.status, ...(settled.body ? { type: 'application/json' } : {}) });
        if (settled.body) await say({ id: nr, body: toText(new TextEncoder().encode(JSON.stringify(settled.body))) });
        return await say({ id: nr, end: true });
      }
    } catch { return this.#refuse(id, session, nr, 500, 'Das hat nicht geklappt. Versuch es bitte noch einmal.'); }
    const checked = phonePath(method, path);
    if (!checked) return this.#refuse(id, session, nr, 403, 'Das geht nur am Rechner.');
    try {
      const answer = await this.#tools.local({ method, path: checked, signal, ...(type ? { type } : {}), ...(method === 'POST' ? { body } : {}) });
      const kind = answer.headers.get('content-type');
      await say({ id: nr, status: answer.status, ...(kind ? { type: kind } : {}) });
      for await (const chunk of answer.body ?? []) for (let at = 0; at < chunk.length; at += partBytes) await say({ id: nr, body: toText(chunk.subarray(at, at + partBytes)) });
    } catch (error) { if (!signal.aborted) await say({ id: nr, status: 502 }); else if (!(error instanceof Error)) throw error; }
    await say({ id: nr, end: true });
  }

  #say(id: string, session: Session, message: ToPhone): Promise<void> {
    return this.#post(id, session, async () => toText(await session.channel!.seal(JSON.stringify(message))));
  }

  #post(id: string, session: Session, packet: () => Promise<string>): Promise<void> {
    const sent = session.sending.then(async () => {
      if (this.#sessions.get(id) !== session) return;
      const answer = await this.#fetch(`/${id}`, { method: 'POST', body: await packet(), signal: AbortSignal.any([this.#end.signal, AbortSignal.timeout(60_000)]) });
      if (!answer.ok) throw new Error(`Der Vermittler antwortet mit ${answer.status}.`);
    }).catch(() => { this.#drop(id); });
    session.sending = sent;
    return sent;
  }
}
