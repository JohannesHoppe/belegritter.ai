import {
  HttpBackend,
  HttpClient,
  HttpErrorResponse,
  provideHttpClient,
} from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import type { PhoneLine } from '../../../../src/remote/phone';
import { PhoneBackend, phoneEvents } from './phone-http';
import { PhoneLink } from './phone-link';

function setUp(request: PhoneLine['request']) {
  const link = {
    line: () => Promise.resolve({ request } as PhoneLine),
  } as PhoneLink;
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      { provide: PhoneLink, useValue: link },
      { provide: HttpBackend, useClass: PhoneBackend },
    ],
  });
  return { http: TestBed.inject(HttpClient), link };
}

describe('Anfragen vom Handy', () => {
  it('gehen durch die Leitung, mit Inhalt und Art', async () => {
    const request = vi.fn<PhoneLine['request']>(() =>
      Promise.resolve(Response.json({ ok: true }, { status: 201 })),
    );
    const { http } = setUp(request);
    expect(await firstValueFrom(http.post('/api/chat', { text: 'Bäckerei' }))).toEqual({
      ok: true,
    });
    const [path, sent] = request.mock.calls[0] ?? [];
    expect([path, sent?.method, sent?.type]).toEqual(['/api/chat', 'POST', 'application/json']);
    expect(new TextDecoder().decode(sent?.body)).toBe('{"text":"Bäckerei"}');
  });

  it('melden Absagen des Rechners so, wie die Oberfläche sie kennt', async () => {
    const { http } = setUp(() =>
      Promise.resolve(
        Response.json({ code: 'phone', message: 'Nur am Rechner.' }, { status: 403 }),
      ),
    );
    const error: unknown = await firstValueFrom(http.get('/api/prompt')).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HttpErrorResponse);
    expect(error).toMatchObject({ status: 403, error: { message: 'Nur am Rechner.' } });
  });

  it('melden eine fehlende Verbindung wie einen Server, der nicht antwortet', async () => {
    const request = vi.fn(() => Promise.reject(new Error('weg')));
    const { http } = setUp(request);
    await expect(firstValueFrom(http.post('/api/chat', {}))).rejects.toMatchObject({ status: 0 });
    // Der Rechner kann es trotzdem bekommen haben. Noch einmal schickt es nur der Nutzer.
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('setzen Ereignisse zusammen, auch wenn sie in Stücken kommen, und melden das Ende', async () => {
    const parts = ['data: {"a"', ':1}\n\n:\n\nda', 'ta: 2\n\n'].map((p) =>
      new TextEncoder().encode(p),
    );
    const { link } = setUp(() =>
      Promise.resolve(
        new Response(
          new ReadableStream({
            start(c) {
              parts.forEach((p) => c.enqueue(p));
              c.close();
            },
          }),
        ),
      ),
    );
    const got: string[] = [];
    await new Promise<void>((done) => {
      const events = phoneEvents(link, '/api/events');
      events.onopen = () => got.push('offen');
      events.onmessage = ({ data }) => got.push(data);
      events.onerror = () => {
        got.push(`Ende ${events.readyState}`);
        done();
      };
    });
    expect(got).toEqual(['offen', '{"a":1}', '2', 'Ende 2']);
  });
});
