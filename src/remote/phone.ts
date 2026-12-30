/** Die Seite des Handys: koppeln, verbinden, fragen. Läuft im Browser und benutzt nur, was dort vorhanden ist. */
import { Channel, newPair, randomText, toBytes, toText, type Pair } from './channel.ts';
import { confirmMs, eventReader, partBytes, version, type Hello, type HelloBack, type ToComputer, type ToPhone } from './wire.ts';

export { newPair, type Pair };

/** Was im QR-Code steht, ohne das einmalige Geheimnis. Das behält das Handy. */
export interface Computer { room: string; shared: string }

/** Liest den hinteren Teil der Adresse, aus dem QR-Code oder vom Umzug auf den Startbildschirm (`moving`). */
export function readCode(code: string): (Computer & { secret: string; moving?: true }) | undefined {
  const [, room, shared, secret, moving] = /^#?([\w-]{43})\.([\w-]{87})\.([\w-]{43})(\.umzug)?$/.exec(code) ?? [];
  return room && shared && secret ? { room, shared, secret, ...(moving ? { moving: true } : {}) } : undefined;
}

export interface PhoneTools { relay: string; computer: Computer; own: Pair; /** Nur beim Koppeln und beim Umzug. */ secret?: string; moving?: true; /** Wie der Rechner dieses Handy nennt. */ name: string; fetch?: typeof fetch; /** Nur beim Koppeln: die Zahl, die auch der Rechner zeigt. Danach wartet das Handy, bis der Nutzer dort bestätigt. */ compare?: (number: string) => void; /** Die Verbindung ist zu Ende. */ ended?: () => void }

interface Waiting { head: (head: { status: number; type?: string }) => void; body: ReadableStreamDefaultController<Uint8Array<ArrayBuffer>>; fail: (error: Error) => void }
export const away = 'Dein Rechner ist gerade nicht erreichbar. Ist er an und der Belegritter offen, verbinde ich dich von selbst.';
const refused = 'Der Rechner hat dieses Handy nicht angenommen. Versuch es noch einmal, oder kopple es am Rechner neu.';

/** So lange wartet das Handy auf den Gruß des Vermittlers. */
const greetingMs = 1000;

/** Handy und Rechner sprechen verschiedene Fassungen. Noch einmal versuchen hilft nicht. */
export class Outdated extends Error {}

export class PhoneLine {
  readonly #tools: PhoneTools; readonly #session: string; readonly #end: AbortController; readonly #channel: Channel;
  readonly #waiting = new Map<number, Waiting>();
  #next = 1; #sending: Promise<unknown> = Promise.resolve();

  private constructor(tools: PhoneTools, session: string, end: AbortController, channel: Channel) { this.#tools = tools; this.#session = session; this.#end = end; this.#channel = channel; }

  /** Verbindet und weist sich aus. Erst wenn der Rechner das bestätigt, kommt die Leitung zurück. */
  static async open(tools: PhoneTools): Promise<PhoneLine> {
    const get = tools.fetch ?? fetch, session = randomText(16), end = new AbortController(), address = new URL(`r/${tools.computer.room}/${session}`, tools.relay);
    let slow = setTimeout(() => { end.abort(); }, 20_000);
    try {
      const answer = await get(address, { signal: end.signal });
      if (!answer.ok || !answer.body) throw new Error(away);
      const reader = answer.body.getReader(), events = eventReader(), text = new TextDecoder(), ready: string[] = [];
      const more = async () => {
        const { value, done } = await reader.read();
        if (done) throw new Error(refused);
        ready.push(...events(text.decode(value, { stream: true })));
      };
      // Der Vermittler grüßt als Erster. Fragt das Handy schon vorher, hält Safari die Antwort manchmal zurück, bis 20 Sekunden später das nächste Lebenszeichen kommt.
      const greeting = more();
      const packet = async (): Promise<string> => { await greeting; while (ready.length === 0) await more(); return ready.shift()!; };
      // Bleibt der Gruß unterwegs hängen, fragt es trotzdem.
      await Promise.race([greeting, new Promise((resolve) => { setTimeout(resolve, greetingMs); })]);
      const fresh = await newPair();
      const hello: Hello = { own: tools.own.shared, fresh: fresh.shared, ...(tools.moving ? { moving: true } : tools.secret ? { pairing: true } : {}) };
      const send = (body: string) => get(address, { method: 'POST', body, signal: end.signal });
      await send(toText(new TextEncoder().encode(JSON.stringify(hello))));
      const back = JSON.parse(new TextDecoder().decode(toBytes(await packet()))) as HelloBack, theirs = back.version ?? 1;
      // Noch bevor der Rechner den Namen erfährt. Sonst stünde dort ein Handy, das nichts lesen kann.
      if (theirs < version) throw new Outdated('Der Belegritter an deinem Rechner ist älter als der auf dem Handy. Bring ihn dort bitte auf den neuesten Stand.');
      if (theirs > version) throw new Outdated('Der Belegritter auf dem Handy ist älter als der am Rechner. Schließ ihn hier bitte ganz und öffne ihn neu.');
      const channel = await Channel.open({ side: 'phone', own: tools.own, fresh, peer: { own: tools.computer.shared, fresh: back.fresh }, ...(tools.secret ? { secret: tools.secret } : {}) });
      await send(toText(await channel.seal(JSON.stringify({ name: tools.name }))));
      if (tools.secret && !tools.moving) {
        // Der Rechner gibt vorher auf. So erfährt das Handy von ihm, wie es ausgeht.
        clearTimeout(slow);
        slow = setTimeout(() => { end.abort(); }, confirmMs + 20_000);
        tools.compare?.(channel.number);
      }
      if (!('ready' in (JSON.parse(await channel.unseal(toBytes(await packet()))) as ToPhone))) throw new Error(away);
      const line = new PhoneLine(tools, session, end, channel);
      void line.#listen(packet);
      return line;
    } catch (error) { end.abort(); if (error instanceof Outdated) throw error; const why = error instanceof Error ? error.message : '';
      throw new Error(why === away ? away : tools.secret ? 'Das Koppeln hat nicht geklappt. Lass dir am Rechner bitte einen neuen QR-Code zeigen.' : why === refused ? refused : away, { cause: error }); } finally { clearTimeout(slow); }
  }

  /** Wie `fetch`, nur dass der eigene Rechner antwortet. */
  async request(path: string, { method = 'GET', body, type, signal }: { method?: string; body?: Uint8Array<ArrayBuffer>; type?: string; signal?: AbortSignal } = {}): Promise<Response> {
    if (this.#end.signal.aborted) throw new Error(away);
    const id = this.#next++;
    const cancel = () => { if (this.#waiting.delete(id)) void this.#say({ id, cancel: true }).catch(() => undefined); };
    let stream!: ReadableStreamDefaultController<Uint8Array<ArrayBuffer>>;
    const content = new ReadableStream<Uint8Array<ArrayBuffer>>({ start: (c) => { stream = c; }, cancel });
    const head = new Promise<{ status: number; type?: string }>((resolve, reject) => {
      this.#waiting.set(id, { head: resolve, body: stream, fail: reject });
      signal?.addEventListener('abort', () => { cancel(); reject(signal.reason as Error); }, { once: true });
    });
    const parts = body ? Array.from({ length: Math.max(1, Math.ceil(body.length / partBytes)) }, (_, i) => toText(body.subarray(i * partBytes, (i + 1) * partBytes))) : [];
    const sent = (async () => {
      await this.#say({ id, method, path, ...(type ? { type } : {}), ...(parts[0] !== undefined ? { body: parts[0] } : {}), ...(parts.length > 1 ? { more: true } : {}) });
      for (let i = 1; i < parts.length; i++) await this.#say({ id, body: parts[i]!, ...(i < parts.length - 1 ? { more: true } : {}) });
    })();
    const { status, type: kind } = await Promise.race([head, sent.then(() => head)]);
    return new Response([204, 205, 304].includes(status) ? null : content, { status, ...(kind ? { headers: { 'Content-Type': kind } } : {}) });
  }

  close(): void {
    if (this.#end.signal.aborted) return;
    this.#end.abort();
    for (const { fail, body } of this.#waiting.values()) { const error = new Error(away); fail(error); try { body.error(error); } catch { /* schon zu Ende gelesen */ } }
    this.#waiting.clear();
    this.#tools.ended?.();
  }

  async #listen(packet: () => Promise<string>): Promise<void> {
    try { for (;;) this.#take(JSON.parse(await this.#channel.unseal(toBytes(await packet()))) as ToPhone); } catch { this.close(); }
  }

  #take(message: ToPhone): void {
    if ('ready' in message) return;
    const waiting = this.#waiting.get(message.id);
    if (!waiting) return;
    if ('status' in message) waiting.head(message);
    else if ('body' in message) waiting.body.enqueue(toBytes(message.body));
    else { this.#waiting.delete(message.id); waiting.body.close(); }
  }

  #say(message: ToComputer): Promise<void> {
    const sent = this.#sending.then(async () => {
      const address = new URL(`r/${this.#tools.computer.room}/${this.#session}`, this.#tools.relay);
      const answer = await (this.#tools.fetch ?? fetch)(address, { method: 'POST', body: toText(await this.#channel.seal(JSON.stringify(message))), signal: this.#end.signal });
      if (!answer.ok) throw new Error(away);
    });
    this.#sending = sent.catch(() => { this.close(); });
    return sent;
  }
}
