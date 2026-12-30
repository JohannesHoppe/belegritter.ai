import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PhoneLink } from './phone-link';
import { Push } from './push';

/** Ein Handy, dessen Browser auf Fragen zur Anmeldung nie antwortet. */
function setUp(permission: 'default' | 'denied') {
  const silent = () => new Promise<never>(() => undefined);
  const worker = { pushManager: { getSubscription: silent, subscribe: silent } };
  const view = {
    PushManager: class {},
    Notification: { permission, requestPermission: () => Promise.resolve('granted') },
    navigator: {
      serviceWorker: { register: () => Promise.resolve(worker), ready: Promise.resolve(worker) },
    },
  };
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: PhoneLink, useValue: { iPhone: 'app' } },
    ],
  });
  const push = TestBed.runInInjectionContext(() => {
    vi.spyOn(TestBed.inject(DOCUMENT), 'defaultView', 'get').mockReturnValue(
      view as unknown as Window & typeof globalThis,
    );
    return TestBed.inject(Push);
  });
  const load = async () => {
    const loaded = push.load();
    TestBed.inject(HttpTestingController).expectOne('/api/push').flush({ key: 'QUJD' });
    await loaded;
  };
  return { push, load };
}

describe('Erlaubnis für Benachrichtigungen', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('fragt, auch wenn der Browser zur Anmeldung nichts sagt', async () => {
    const { push, load } = setUp('default');
    await load();
    expect(push.state()).toBe('off');
  });

  it('merkt, dass der Nutzer es verboten hat', async () => {
    const { push, load } = setUp('denied');
    await load();
    expect(push.state()).toBe('denied');
  });

  it('gibt nach 20 Sekunden auf, wenn Apple oder Google nicht antwortet', async () => {
    const { push, load } = setUp('default');
    await load();
    vi.useFakeTimers();
    const gaveUp = expect(push.turnOn()).rejects.toBeInstanceOf(DOMException);
    await vi.advanceTimersByTimeAsync(20_000);
    await gaveUp;
    expect(push.state()).toBe('off');
  });
});
