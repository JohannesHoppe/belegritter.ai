import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Talk } from '../data/talk';
import { UiToast } from '../ui/toast/ui-toast';
import { NewerVersion } from './newer-version';
import { ON_PHONE } from './on-phone';
import { PhoneBackend } from './phone-http';
import { LOAD_PAGE } from './phone-link';

const cannot = 'Diese Seite lässt sich gerade nicht öffnen. Versuch es bitte gleich noch einmal.';

function setUp({ onPhone = true, online = 'main-NEU.js' } = {}) {
  document.head.insertAdjacentHTML('beforeend', '<script type="text/plain" src="main-ALT.js">');
  const page = vi.fn(() =>
    online
      ? Promise.resolve(new Response(`<script src="${online}"></script>`))
      : Promise.reject(new TypeError('Kein Netz')),
  );
  vi.stubGlobal('fetch', page);
  const load = vi.fn<(address: string) => void>();
  TestBed.configureTestingModule({
    providers: [
      { provide: ON_PHONE, useValue: onPhone },
      { provide: LOAD_PAGE, useValue: load },
    ],
  });
  const error = vi.spyOn(TestBed.inject(UiToast), 'error').mockReturnValue();
  return { newer: TestBed.inject(NewerVersion), load, error, page };
}

describe('Neue Fassung, während die App offen ist', () => {
  afterEach(() => {
    document.querySelector('script[src="main-ALT.js"]')?.remove();
    sessionStorage.clear();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('lädt die gewünschte Seite neu und behält, was im Feld steht', async () => {
    const { newer, load, error } = setUp();
    TestBed.inject(Talk).draft.set('Welche Belege');
    await newer.openPage('/belege');
    expect(load.mock.calls).toEqual([['/belege']]);
    expect(error).not.toHaveBeenCalled();

    TestBed.resetTestingModule();
    setUp();
    expect(TestBed.inject(Talk).draft()).toBe('Welche Belege');
  });

  it('lädt für dieselbe Fassung nur einmal und sagt danach, dass es nicht geht', async () => {
    const { newer, load, error } = setUp();
    await newer.openPage('/belege');
    await newer.openPage('/belege');
    expect(load).toHaveBeenCalledOnce();
    expect(error.mock.calls).toEqual([[cannot]]);
  });

  it.each([
    ['ohne Netz', ''],
    ['wenn keine andere Fassung bereitliegt', 'main-ALT.js'],
  ])('lädt nicht %s', async (_, online) => {
    const { newer, load, error } = setUp({ online });
    await newer.openPage('/belege');
    expect(load).not.toHaveBeenCalled();
    expect(error.mock.calls).toEqual([[cannot]]);
  });

  it('wartet, bis alles beim Rechner ist', async () => {
    vi.useFakeTimers();
    const { newer, load } = setUp();
    const requests = TestBed.inject(PhoneBackend);
    requests.writing = 1;
    const opened = newer.openPage('/belege');
    await vi.advanceTimersByTimeAsync(500);
    expect(load).not.toHaveBeenCalled();
    requests.writing = 0;
    await vi.advanceTimersByTimeAsync(350);
    await opened;
    expect(load).toHaveBeenCalledOnce();
  });

  it('fragt bei einem Fenster vorher, denn auf der Seite kann etwas Angefangenes stehen', async () => {
    const { newer, load } = setUp();
    await newer.openWindow();
    expect(document.body.textContent).toContain('Lade mich dafür bitte neu.');
    expect(load).not.toHaveBeenCalled();
    [...document.querySelectorAll('button')]
      .find((b) => b.textContent?.includes('Neu laden'))
      ?.click();
    await vi.waitFor(() => expect(load).toHaveBeenCalledOnce());
  });
});
