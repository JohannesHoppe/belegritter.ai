import {
  HttpBackend,
  HttpErrorResponse,
  type HttpEvent,
  HttpHeaders,
  type HttpRequest,
  HttpResponse,
} from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import type { EventStream } from '../data/api';
import { PhoneLink } from './phone-link';

/** Schickt jede Anfrage der Oberfläche durch die Leitung zum Rechner statt an den Server, von dem die Seite kommt. */
@Injectable({ providedIn: 'root' })
export class PhoneBackend implements HttpBackend {
  private readonly link = inject(PhoneLink);
  /** So viele Anfragen, die etwas ändern, sind gerade unterwegs. */
  writing = 0;

  handle(request: HttpRequest<unknown>): Observable<HttpEvent<unknown>> {
    return new Observable((subscriber) => {
      const stop = new AbortController();
      const changes = request.method !== 'GET' ? 1 : 0;
      this.writing += changes;
      const sent = this.send(request, stop.signal).finally(() => {
        this.writing -= changes;
      });
      sent.then(
        (response) => {
          subscriber.next(response);
          subscriber.complete();
        },
        (error: unknown) => {
          if (!stop.signal.aborted) subscriber.error(error);
        },
      );
      return () => stop.abort();
    });
  }

  private async send(
    request: HttpRequest<unknown>,
    signal: AbortSignal,
  ): Promise<HttpResponse<unknown>> {
    const { method, urlWithParams: url, responseType } = request;
    const lost = (error: unknown) => {
      throw new HttpErrorResponse({ status: 0, url, error });
    };
    const body = request.serializeBody();
    const type = request.headers.get('Content-Type') ?? request.detectContentTypeHeader();
    const line = await this.link.line().catch(lost);
    const answer = await line
      .request(url, {
        method,
        signal,
        ...(type ? { type } : {}),
        ...(body === null
          ? {}
          : { body: new Uint8Array(await new Response(body as BodyInit).arrayBuffer()) }),
      })
      .catch(lost);
    const headers = new HttpHeaders({ 'Content-Type': answer.headers.get('Content-Type') ?? '' });
    const content = await (
      responseType === 'blob' && answer.ok
        ? answer.blob()
        : answer
            .text()
            .then((text) => (responseType === 'json' || !answer.ok ? parsed(text) : text))
    ).catch(lost);
    if (!answer.ok)
      throw new HttpErrorResponse({ status: answer.status, url, headers, error: content });
    return new HttpResponse({ status: answer.status, url, headers, body: content });
  }
}

function parsed(text: string): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

/** Der Strom der Ereignisse durch dieselbe Leitung. Nach einem Abbruch verbindet sich `Live` neu. */
export function phoneEvents(link: PhoneLink, url: string): EventStream {
  const stop = new AbortController();
  const stream: EventStream = {
    onopen: null,
    onmessage: null,
    onerror: null,
    readyState: 0,
    close: () => stop.abort(),
  };
  const follow = async () => {
    const line = await link.line();
    const answer = await line.request(url, { signal: stop.signal });
    if (!answer.ok || !answer.body) throw new Error('Keine Ereignisse');
    stream.readyState = 1;
    stream.onopen?.(new Event('open'));
    const reader = answer.body.pipeThrough(new TextDecoderStream()).getReader();
    for (let rest = ''; ;) {
      const { value, done } = await reader.read();
      if (done) throw new Error('Die Verbindung ist zu Ende');
      const parts = (rest + value).split('\n\n');
      rest = parts.pop() ?? '';
      for (const part of parts)
        if (part.startsWith('data: '))
          stream.onmessage?.(new MessageEvent('message', { data: part.slice(6) }));
    }
  };
  follow().catch(() => {
    if (stop.signal.aborted) return;
    stream.readyState = 2;
    stream.onerror?.(new Event('error'));
  });
  return stream;
}
