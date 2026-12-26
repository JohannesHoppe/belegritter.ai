import { setTimeout as sleep } from 'node:timers/promises';

export interface PublicApiOptions { baseUrl?: string; pauseMs?: number; backoffMs?: number }

export class LexwareError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** Die Nummer hilft beim Suchen nach der Ursache, der Satz davor dem Nutzer. */
function inWords(status: number): string {
  const what = status === 401 ? 'Lexware nimmt deinen Schlüssel nicht mehr an. Erstelle in Lexware bitte einen neuen'
    : status === 403 ? 'Deinem Schlüssel fehlt dafür vermutlich die Berechtigung. Sie lässt sich nur mit einem neuen Schlüssel erteilen'
    : status === 404 ? 'Das gibt es in Lexware nicht mehr'
    : status === 429 ? 'Lexware ist gerade überlastet. Versuch es bitte in ein paar Minuten noch einmal'
    : status >= 500 ? 'Lexware hat gerade selbst eine Störung. Versuch es bitte in ein paar Minuten noch einmal'
    : 'Lexware nimmt das so nicht an';
  return `${what} (Fehler ${status}).`;
}

/** Lexware nennt bei einer Ablehnung die Felder, an denen es lag. */
async function rejectedFields(response: Response): Promise<string> {
  const body: unknown = await response.json().catch(() => undefined);
  const issues = typeof body === 'object' && body !== null && 'IssueList' in body && Array.isArray(body.IssueList) ? body.IssueList as { source?: unknown; i18nKey?: unknown }[] : [];
  const fields = issues.flatMap(({ source, i18nKey }) => (typeof source === 'string' ? [`${source} (${String(i18nKey)})`] : []));
  if (typeof body === 'object' && body !== null && 'message' in body && /exactly one billing address/i.test(String(body.message))) return ' Am Kunden muss in Lexware genau eine Rechnungsadresse stehen.';
  return fields.length > 0 ? ` Abgelehnt wegen ${fields.join(', ')}.` : '';
}

/** Zugang zur Public API von Lexware Office. Eine Anfrage nach der anderen, weil höchstens zwei je Sekunde erlaubt sind. */
export class PublicApi {
  #key: string;
  readonly #baseUrl: string;
  readonly #pauseMs: number;
  readonly #backoffMs: number;
  #queue: Promise<unknown> = Promise.resolve();

  constructor(key: string, { baseUrl = 'https://api.lexware.io/v1', pauseMs = 600, backoffMs = 2000 }: PublicApiOptions = {}) {
    this.#key = key;
    this.#baseUrl = baseUrl;
    this.#pauseMs = pauseMs;
    this.#backoffMs = backoffMs;
  }

  /** Ab dem nächsten Aufruf gilt dieser Schlüssel. */
  useKey(key: string): void { this.#key = key; }

  get<T>(path: string): Promise<T> { return this.#send('GET', path); }
  post<T>(path: string, body: unknown): Promise<T> { return this.#send('POST', path, JSON.stringify(body)); }
  put<T>(path: string, body: unknown): Promise<T> { return this.#send('PUT', path, JSON.stringify(body)); }

  // Nur `*/*` liefert immer das Original: Wer bei einer XRechnung ein PDF verlangt, bekommt eine Vorschau, und XML zu verlangen scheitert an jedem PDF.
  /** Den hochgeladenen Beleg selbst, bei einer XRechnung also XML. Mit `resource`, etwa `invoices`, die Datei zu einer Rechnung, die in Lexware geschrieben ist. */
  download(id: string, resource?: string, accept = '*/*'): Promise<Uint8Array> { return this.#send('GET', resource ? `/${resource}/${id}/file` : `/files/${id}`, undefined, accept, async (r) => new Uint8Array(await r.arrayBuffer())); }

  upload(file: Uint8Array<ArrayBuffer>, name: string, type: string): Promise<{ id: string; voucherId: string }> {
    const body = new FormData();
    body.append('type', 'voucher');
    body.append('file', new Blob([file], { type }), name);
    return this.#send('POST', '/files', body);
  }

  /** Hängt eine Datei an einen Beleg, den es schon gibt. */
  attach(voucherId: string, file: Uint8Array<ArrayBuffer>, name: string, type: string): Promise<{ id: string }> {
    const body = new FormData();
    body.append('file', new Blob([file], { type }), name);
    return this.#send('POST', `/vouchers/${voucherId}/files`, body);
  }

  #send<T>(method: string, path: string, body?: string | FormData, accept = 'application/json', read: (r: Response) => Promise<unknown> = (r) => r.json()): Promise<T> {
    const result = this.#queue.then(() => this.#attempt(method, path, body, accept, read) as Promise<T>);
    this.#queue = result.catch(() => {}).then(() => sleep(this.#pauseMs));
    return result;
  }

  /** Eine Datei von 5 MB braucht auf einer langsamen Leitung mehr als eine Minute. Bräche er vorher ab, bliebe jedes Mal unklar, ob sie ankam. */
  async #attempt(method: string, path: string, body: string | FormData | undefined, accept: string, read: (r: Response) => Promise<unknown>): Promise<unknown> {
    for (let attempt = 0; ; attempt++) {
      const response = await fetch(this.#baseUrl + path, {
        method, signal: AbortSignal.timeout(body instanceof FormData ? 180_000 : 30_000), redirect: 'error', ...(body !== undefined ? { body } : {}),
        headers: { Authorization: `Bearer ${this.#key}`, Accept: accept, ...(typeof body === 'string' ? { 'Content-Type': 'application/json' } : {}) },
      });
      if (response.ok) return await read(response);
      const issues = await rejectedFields(response);
      // 429 heißt: nicht bearbeitet. Nur dann ist ein zweiter Versuch auch beim Schreiben gefahrlos.
      if (response.status !== 429 || attempt === 3) throw new LexwareError(`${inWords(response.status)}${issues}`, response.status);
      await sleep(this.#backoffMs * 2 ** attempt);
    }
  }
}

/** Ein Tag als Zeitpunkt, wie ihn die Public API für Belegdaten verlangt. */
export const noon = (day: string) => `${day}T12:00:00.000+01:00`;
