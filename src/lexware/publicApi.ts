import { termsText, type PaymentTerms } from '../core/salesDraft.ts';
import { setTimeout as sleep } from 'node:timers/promises';
import { isOffline } from '../core/words.ts';

export interface PublicApiOptions { baseUrl?: string; pauseMs?: number; backoffMs?: number; /** Bricht ab, was gerade unterwegs ist. */ signal?: () => AbortSignal | undefined }

export class LexwareError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** Die Anfrage hat diesen Rechner nie verlassen. Lexware weiß davon nichts, deshalb darf auch Schreibendes gefahrlos noch einmal hinaus. */
export class NotSent extends Error {
  constructor(cause: unknown) { super(cause instanceof Error ? cause.message : String(cause), { cause }); }
}

/** Der Nutzer hat Stopp gesagt. */
export class Stopped extends Error { constructor() { super('Angehalten.'); } }

/** Eine Anfrage, die wegen des Stopps nie hinausging, trägt ihn als Ursache. */
export const isStop = (error: unknown): boolean => error instanceof Stopped || (error instanceof NotSent && error.cause instanceof Stopped);

/** Sicher nicht geschehen: nie abgeschickt oder von Lexware klar abgelehnt. Bei allem anderen kann die Änderung angekommen sein. */
export const certainlyNot = (error: unknown): boolean => error instanceof NotSent || (error instanceof LexwareError && error.status < 500);

const noInternet = ['ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'ENETDOWN', 'EHOSTUNREACH'], noConnection = [...noInternet, 'ECONNREFUSED', 'UND_ERR_CONNECT_TIMEOUT'];
/** Woran `fetch` scheiterte, steht in der Ursache, bei mehreren versuchten Adressen in einer Liste. */
function codesOf(error: unknown): string[] {
  if (!(error instanceof Error)) return [];
  const own = 'code' in error && typeof error.code === 'string' ? [error.code] : [];
  return [...own, ...(error instanceof AggregateError ? error.errors.flatMap(codesOf) : []), ...codesOf(error.cause)];
}
const neverConnected = (error: unknown): boolean => { const codes = codesOf(error); return codes.length > 0 && codes.every((c) => noConnection.includes(c)); };

export type Trouble = 'offline' | 'lexware' | 'cloud';
/** Was vorübergehend nicht geht und sich mit Warten erledigt. Ein nacktes 500 gehört nicht dazu: So antwortet Lexware auch auf einzelne Belege, mit denen es nie zurechtkommt. */
export function troubleIn(error: unknown): Exclude<Trouble, 'cloud'> | undefined {
  if (error instanceof LexwareError) return [429, 502, 503, 504].includes(error.status) ? 'lexware' : undefined;
  if (codesOf(error).some((c) => noInternet.includes(c))) return 'offline';
  return isOffline(error) ? 'lexware' : undefined;
}

/** Die Nummer hilft beim Suchen nach der Ursache, der Satz davor dem Nutzer. */
function inWords(status: number): string {
  const what = status === 401 ? 'Lexware nimmt deinen Schlüssel nicht mehr an. Erstelle in Lexware bitte einen neuen'
    : status === 403 ? 'Deinem Schlüssel fehlt dafür vermutlich die Berechtigung. Sie lässt sich nur mit einem neuen Schlüssel erteilen'
    : status === 404 ? 'Das gibt es in Lexware nicht mehr. Hol bitte den neuen Stand und sieh nach'
    : status === 429 ? 'Lexware ist gerade überlastet. Versuch es bitte in ein paar Minuten noch einmal'
    : status >= 500 ? 'Lexware hat gerade selbst eine Störung. Versuch es bitte in ein paar Minuten noch einmal'
    : 'Lexware nimmt das so nicht an';
  return `${what} (Fehler ${status}).`;
}

/** Abgelehnt ist, was in der Anfrage steht. Bei allem anderen hilft es nicht, die Angaben zu ändern. */
const refusesContent = (status: number) => status >= 400 && status < 500 && ![401, 403, 404, 429].includes(status);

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
  readonly #signal: () => AbortSignal | undefined;
  #queue: Promise<unknown> = Promise.resolve();

  constructor(key: string, { baseUrl = 'https://api.lexware.io/v1', pauseMs = 600, backoffMs = 2000, signal = () => undefined }: PublicApiOptions = {}) {
    this.#key = key;
    this.#baseUrl = baseUrl;
    this.#pauseMs = pauseMs;
    this.#backoffMs = backoffMs;
    this.#signal = signal;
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
    const stop = this.#signal();
    const result = this.#queue.then(() => this.#attempt(method, path, body, accept, read, stop) as Promise<T>);
    this.#queue = result.catch(() => {}).then(() => sleep(this.#pauseMs));
    return result;
  }

  /** Eine Datei von 5 MB braucht auf einer langsamen Leitung mehr als eine Minute. Bräche er vorher ab, bliebe jedes Mal unklar, ob sie ankam. */
  async #attempt(method: string, path: string, body: string | FormData | undefined, accept: string, read: (r: Response) => Promise<unknown>, stop: AbortSignal | undefined): Promise<unknown> {
    for (let attempt = 0; ; attempt++) {
      if (stop?.aborted) throw new NotSent(stop.reason);
      const limit = AbortSignal.timeout(body instanceof FormData ? 180_000 : 30_000);
      const response = await fetch(this.#baseUrl + path, {
        method, signal: stop ? AbortSignal.any([limit, stop]) : limit, redirect: 'error', ...(body !== undefined ? { body } : {}),
        headers: { Authorization: `Bearer ${this.#key}`, Accept: accept, ...(typeof body === 'string' ? { 'Content-Type': 'application/json' } : {}) },
      }).catch((error: unknown) => { throw neverConnected(error) ? new NotSent(error) : error; });
      if (response.ok) return await read(response);
      const issues = await rejectedFields(response);
      // 429 heißt: nicht bearbeitet. Nur dann ist ein zweiter Versuch auch beim Schreiben gefahrlos.
      if (response.status !== 429 || attempt === 3) throw new LexwareError(`${inWords(response.status)}${issues}${refusesContent(response.status) ? ' Prüf bitte die Angaben und versuch es noch einmal.' : ''}`, response.status);
      // Ein Stopp beendet die Pause sofort, oben wird daraus `NotSent`.
      await sleep(this.#backoffMs * 2 ** attempt, undefined, stop ? { signal: stop } : {}).catch((error: unknown) => { if (!stop?.aborted) throw error; });
    }
  }
}

/** Ein Tag als Zeitpunkt, wie ihn die Public API für Belegdaten verlangt. */
export const noon = (day: string) => `${day}T12:00:00.000+01:00`;
export const paymentConditions = (terms: PaymentTerms) => ({ paymentTermLabel: termsText(terms), paymentTermDuration: terms.days, ...(terms.discount ? { paymentDiscountConditions: { discountPercentage: terms.discount.percent, discountRange: terms.discount.days } } : {}) });
/** Das Leistungsdatum einer Rechnung: ein Tag oder ein Zeitraum. */
export const serviceAt = (day: string, until?: string) => (until ? { shippingType: 'serviceperiod', shippingDate: noon(day), shippingEndDate: noon(until) } : { shippingType: 'service', shippingDate: noon(day) });
