import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpBackend, HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Setup } from '@protocol';
import type { PhoneLine } from '../../../src/remote/phone';
import { App } from './app';
import { ON_PHONE } from './phone/on-phone';
import { OPEN_LINE } from './phone/phone-link';
import { PhoneStore } from './phone/phone-store';

describe('Start am Handy', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('verbindet sich von selbst neu, wenn die Leitung vor der ersten Antwort abreißt', async () => {
    vi.useFakeTimers();
    const close = vi.fn();
    const open = vi.fn(() => Promise.resolve({ close } as unknown as PhoneLine));
    const missing: Setup = { state: 'missing' };
    const handle = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })))
      .mockImplementation(() => of(new HttpResponse({ status: 200, body: missing })));
    TestBed.configureTestingModule({
      providers: [
        { provide: ON_PHONE, useValue: true },
        { provide: OPEN_LINE, useValue: open },
        {
          provide: PhoneStore,
          useValue: { read: () => Promise.resolve({ computer: {}, own: {} }) },
        },
        { provide: HttpBackend, useValue: { handle } },
      ],
    });
    const view = TestBed.inject(DOCUMENT).defaultView as Window;
    vi.spyOn(view, 'top', 'get').mockReturnValue(view as WindowProxy);
    const fixture = TestBed.createComponent(App);
    const shown = async (ms: number) => {
      await vi.advanceTimersByTimeAsync(ms);
      fixture.detectChanges();
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      return (fixture.nativeElement as HTMLElement).textContent;
    };
    expect(await shown(0)).toContain('Dein Rechner antwortet nicht');
    expect([open.mock.calls.length, close.mock.calls.length]).toEqual([1, 1]);

    expect(await shown(1000)).toContain('noch nicht mit Lexware verbunden');
    expect([open.mock.calls.length, handle.mock.calls.length]).toEqual([2, 2]);
  });
});
