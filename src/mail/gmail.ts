import { setTimeout as wait } from 'node:timers/promises';
import { MailSignedOut, requestTokens, unreachable, type GoogleApp, type Tokens } from './googleSignIn.ts';

export interface Attachment { mailId: string; name: string; bytes: number; read(): Promise<Uint8Array> }
export interface Mail { id: string; attachments: Attachment[] }
/** So viel braucht die Suche von einem Postfach. Ein anderes als Gmail kann dasselbe anbieten. */
export interface Mailbox { find(query: string, most: number): Promise<string[]>; open(id: string): Promise<Mail> }

interface Part { filename?: string; body?: { attachmentId?: string; size?: number; data?: string }; parts?: Part[] }

const base = 'https://gmail.googleapis.com/gmail/v1/users/me/messages';
const decode = (data: string) => new Uint8Array(Buffer.from(data, 'base64url'));

/** Liest im Gmail-Postfach des Nutzers. Es gibt hier absichtlich nur lesende Aufrufe. */
export class Gmail implements Mailbox {
  readonly #app: GoogleApp;
  readonly #refresh: string;
  readonly #load: typeof fetch;
  readonly #pause: (ms: number) => Promise<unknown>;
  readonly #signal: () => AbortSignal | undefined;
  #tokens: Tokens | undefined;

  constructor(app: GoogleApp, refresh: string, load: typeof fetch = fetch, pause: (ms: number) => Promise<unknown> = wait, /** Bricht ab, was gerade unterwegs ist. */ signal: () => AbortSignal | undefined = () => undefined) {
    this.#app = app;
    this.#refresh = refresh;
    this.#load = load;
    this.#pause = pause;
    this.#signal = signal;
  }

  /** Höchstens `most` Mails, die neuesten zuerst. */
  async find(query: string, most: number): Promise<string[]> {
    const { messages = [] } = await this.#get<{ messages?: { id: string }[] }>(`?${new URLSearchParams({ q: query, maxResults: String(most) })}`);
    return messages.map((m) => m.id);
  }

  async open(id: string): Promise<Mail> {
    const { payload } = await this.#get<{ payload?: Part }>(`/${encodeURIComponent(id)}?format=full`);
    const parts = (part: Part): Part[] => [part, ...(part.parts ?? []).flatMap(parts)];
    return {
      id, attachments: (payload ? parts(payload) : []).flatMap(({ filename, body }) => (filename && body ? [{
        mailId: id, name: filename, bytes: body.size ?? 0,
        read: async () => decode(body.data ?? (body.attachmentId ? (await this.#get<{ data?: string }>(`/${encodeURIComponent(id)}/attachments/${encodeURIComponent(body.attachmentId)}`)).data ?? '' : '')),
      }] : [])),
    };
  }

  async #get<T>(path: string): Promise<T> {
    const stop = this.#signal();
    for (let attempt = 0; ; attempt++) {
      stop?.throwIfAborted();
      // Eine Minute Reserve, damit die Erlaubnis nicht unterwegs abläuft.
      if (!this.#tokens || this.#tokens.expiresAt < Date.now() + 60_000) this.#tokens = await requestTokens(this.#app, { grant_type: 'refresh_token', refresh_token: this.#refresh }, this.#load);
      const response = await this.#load(base + path, { headers: { authorization: `Bearer ${this.#tokens.access}` }, signal: AbortSignal.any([AbortSignal.timeout(30_000), ...(stop ? [stop] : [])]), redirect: 'error' }).catch(() => { stop?.throwIfAborted(); return unreachable(); });
      if (response.ok) return await response.json() as T;
      if (response.status === 401) {
        if (attempt > 0) throw new MailSignedOut('Google lässt mich nicht mehr in dein Postfach. Melde dich bitte neu an.');
        this.#tokens = undefined;
        continue;
      }
      const why = await response.text().catch(() => '');
      if (attempt < 4 && (response.status === 429 || response.status >= 500 || (response.status === 403 && /rate.?limit/i.test(why)))) { await this.#pause(1000 * 2 ** attempt); continue; }
      if (response.status === 403) throw new Error('Google erlaubt den Zugriff auf dein Postfach nicht. Ist die Gmail API im Google-Projekt eingeschaltet?');
      throw new Error('Gmail antwortet gerade nicht richtig. Ich versuche es später noch einmal.');
    }
  }
}
