import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Outdated, type Pair, type PhoneLine } from '../../../../src/remote/phone';
import { LOAD_PAGE, OPEN_LINE, PhoneLink } from './phone-link';
import { PhoneStore, type Paired } from './phone-store';

const code = (sign: string) => `#${sign.repeat(43)}.${sign.repeat(87)}.${sign.repeat(43)}`;
const paired = (sign: string): Paired => ({
  computer: { room: sign.repeat(43), shared: sign.repeat(87) },
  own: {} as Pair,
});

function setUp(before?: Paired) {
  let kept = before;
  const open = vi.fn<typeof PhoneLine.open>(() => Promise.resolve({} as PhoneLine));
  /** Lädt nicht wirklich neu, stellt aber die Adresse um. */
  const load = vi.fn((address: string) => history.replaceState(null, '', address));
  const store = {
    tryOut: vi.fn(() => Promise.resolve()),
    read: () => Promise.resolve(kept),
    write: (next: Paired) => {
      kept = next;
      return Promise.resolve();
    },
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: PhoneStore, useValue: store },
      { provide: OPEN_LINE, useValue: open },
      { provide: LOAD_PAGE, useValue: load },
    ],
  });
  // Der Testlauf selbst steckt in einem Rahmen.
  const view = TestBed.inject(DOCUMENT).defaultView;
  vi.spyOn(view as Window, 'top', 'get').mockReturnValue(view as WindowProxy);
  return { link: TestBed.inject(PhoneLink), open, load, store, kept: () => kept };
}

describe('Koppeln am Handy', () => {
  afterEach(() => {
    location.hash = '';
    sessionStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('geschieht nie allein durch den Link, erst nach einem Ja', async () => {
    const { link, open, kept } = setUp();
    location.hash = code('B');
    await link.begin();
    expect([link.state(), link.offer()?.replaces, location.hash]).toEqual(['confirm', false, '']);
    expect(open).not.toHaveBeenCalled();
    expect(kept()).toBeUndefined();

    await link.accept();
    expect([link.state(), kept()?.computer]).toEqual(['open', paired('B').computer]);
  });

  it('verbindet sich von selbst, sobald der Rechner wieder an ist, und nur solange jemand hinsieht', async () => {
    vi.useFakeTimers();
    try {
      vi.spyOn(Math, 'random').mockReturnValue(0.5);
      const { link, open } = setUp(paired('A'));
      open.mockRejectedValue(new Error('Der Rechner ist aus.'));
      await link.begin();
      expect([link.state(), open.mock.calls.length]).toEqual(['away', 1]);
      await vi.advanceTimersByTimeAsync(1000);
      expect([link.state(), open.mock.calls.length]).toEqual(['away', 2]);

      const seen = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      await vi.advanceTimersByTimeAsync(60_000);
      expect(open).toHaveBeenCalledTimes(2);

      seen.mockReturnValue('visible');
      open.mockResolvedValue({ request: () => Promise.resolve({}) } as unknown as PhoneLine);
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(0);
      expect(link.state()).toBe('open');
      await vi.advanceTimersByTimeAsync(60_000);
      expect(open).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('prüft die Leitung, sobald jemand zurückkommt, denn im Hintergrund kann sie gestorben sein', async () => {
    const { link, open } = setUp(paired('A'));
    const line = {
      request: vi.fn(() => Promise.resolve({})),
      check: vi.fn(() => Promise.resolve()),
    };
    open.mockResolvedValue(line as unknown as PhoneLine);
    await link.begin();
    const seen = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => expect(line.request).toHaveBeenCalledTimes(1));
    expect(line.check).not.toHaveBeenCalled();
    seen.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => expect(line.check).toHaveBeenCalledTimes(1));
  });

  it('fragt immer seltener, solange der Rechner aus ist, auch wenn die Leitung kurz aufgeht', async () => {
    vi.useFakeTimers();
    try {
      const { link, open } = setUp(paired('A'));
      open.mockRejectedValue(new Error('Der Rechner ist aus.'));
      await link.begin();
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      expect(open.mock.calls.length).toBeLessThan(30);

      open.mockClear();
      open.mockResolvedValue({ close: () => undefined } as unknown as PhoneLine);
      await vi.advanceTimersByTimeAsync(40_000);
      open.mockClear();
      for (let s = 0; s < 600; s++) {
        void link.lose();
        await vi.advanceTimersByTimeAsync(1000);
      }
      expect(open.mock.calls.length).toBeLessThan(40);
    } finally {
      vi.useRealTimers();
    }
  });

  it('warnt, bevor es die Verbindung zu einem anderen Rechner ersetzt, und lässt sie nach einem Nein stehen', async () => {
    const { link, open, kept } = setUp(paired('A'));
    location.hash = code('B');
    await link.begin();
    expect([link.state(), link.offer()?.replaces]).toEqual(['confirm', true]);

    await link.decline();
    expect([link.state(), kept()]).toEqual(['open', paired('A')]);
    expect(open.mock.calls.map(([tools]) => tools.computer)).toEqual([paired('A').computer]);
  });

  it('behält die bisherige Verbindung, wenn der neue Rechner nicht bestätigt', async () => {
    const { link, open, kept } = setUp(paired('A'));
    location.hash = code('B');
    await link.begin();
    open.mockImplementationOnce((tools) => {
      tools.compare?.('012345');
      expect([link.state(), link.number(), kept()]).toEqual(['compare', '012 345', paired('A')]);
      return Promise.reject(new Error('abgelehnt'));
    });
    await link.accept();
    expect([link.state(), kept()]).toEqual(['open', paired('A')]);
  });

  it('meldet sich gar nicht erst beim Rechner, wenn der Browser den Schlüssel nicht speichert', async () => {
    const { link, open, store, kept } = setUp();
    location.hash = code('B');
    await link.begin();
    store.tryOut.mockRejectedValueOnce(new DOMException('The object can not be cloned.'));
    await link.accept();
    expect([link.state(), link.message()]).toEqual([
      'new',
      'Das Handy konnte nicht gekoppelt werden. Versuch es bitte noch einmal.',
    ]);
    expect(open).not.toHaveBeenCalled();
    expect(kept()).toBeUndefined();
  });

  it('trennt die Leitung, wenn das Speichern nach der Bestätigung scheitert', async () => {
    const { link, open, store } = setUp();
    const close = vi.fn();
    open.mockResolvedValueOnce({ close } as unknown as PhoneLine);
    vi.spyOn(store, 'write').mockRejectedValueOnce(new DOMException('Quota exceeded.'));
    location.hash = code('B');
    await link.begin();
    await link.accept();
    expect([link.state(), close.mock.calls.length]).toEqual(['new', 1]);
    expect(link.message()).toContain('Versuch es bitte noch einmal.');
  });

  it('zeigt nie, was der Browser auf Englisch meldet', async () => {
    const { link, store } = setUp();
    vi.spyOn(store, 'read').mockRejectedValue(new DOMException('Internal error.'));
    await link.begin();
    expect([link.state(), link.message()]).toEqual(['new', '']);
  });

  /** Ein iPhone: in Safari oder als App auf dem Startbildschirm. */
  const iPhone = (standalone: boolean) => {
    vi.stubGlobal(
      'navigator',
      Object.create(navigator, {
        standalone: { value: standalone },
        storage: { value: undefined },
        userAgent: { value: 'iPhone' },
      }),
    );
  };

  /** Eine Leitung, über die der Rechner den Code für den Umzug gibt. */
  const moving = `${code('B').slice(1)}.umzug`;
  const line = (ok = true) => ({
    request: vi.fn(() =>
      Promise.resolve(Response.json({ code: moving }, { status: ok ? 200 : 403 })),
    ),
  });

  it('koppelt am iPhone erst im Browser und stellt danach den Code für den Startbildschirm in die Adresse', async () => {
    iPhone(false);
    const { link, open, load } = setUp();
    open.mockResolvedValue(line() as unknown as PhoneLine);
    location.hash = code('B');
    await link.begin();
    expect([link.iPhone, link.state(), link.installing()]).toEqual(['browser', 'confirm', false]);
    await link.accept();
    expect([link.state(), location.hash]).toEqual(['open', `#${moving}`]);
    expect(load).toHaveBeenCalledOnce();

    // Neu geladen: Jetzt steht die Anleitung da.
    TestBed.resetTestingModule();
    const next = setUp(paired('B'));
    await next.link.begin();
    expect([next.link.installing(), location.hash]).toEqual([true, `#${moving}`]);
    next.link.later();
    expect([next.load.mock.calls.length, location.hash]).toEqual([1, '']);
  });

  it('zeigt die Anleitung für den Startbildschirm auch, wenn der Rechner erst beim zweiten Mal antwortet', async () => {
    vi.useFakeTimers();
    try {
      iPhone(false);
      const first = setUp();
      first.open.mockResolvedValue(line() as unknown as PhoneLine);
      location.hash = code('B');
      await first.link.begin();
      await first.link.accept();

      TestBed.resetTestingModule();
      const { link, open } = setUp(paired('B'));
      open.mockRejectedValueOnce(new Error('keine Antwort'));
      open.mockResolvedValue(line() as unknown as PhoneLine);
      await link.begin();
      expect([link.state(), link.installing()]).toEqual(['away', false]);
      await vi.advanceTimersByTimeAsync(10_000);
      expect([link.state(), link.installing()]).toEqual(['open', true]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('bleibt gekoppelt, wenn der Rechner den Startbildschirm noch nicht kennt', async () => {
    iPhone(false);
    const { link, open, kept } = setUp();
    open.mockResolvedValue(line(false) as unknown as PhoneLine);
    location.hash = code('B');
    await link.begin();
    await link.accept();
    expect([link.state(), link.installing(), !!kept()]).toEqual(['open', false, true]);
  });

  it('ist in der App vom Startbildschirm ohne Frage verbunden, auch beim nächsten Öffnen mit demselben Code', async () => {
    iPhone(true);
    const { link, open, kept } = setUp();
    location.hash = moving;
    await link.begin();
    expect([link.state(), location.hash, kept()?.computer]).toEqual([
      'open',
      '',
      paired('B').computer,
    ]);
    expect(open.mock.lastCall?.[0]).toMatchObject({ moving: true, secret: 'B'.repeat(43) });

    TestBed.resetTestingModule();
    const next = setUp(paired('B'));
    location.hash = moving;
    await next.link.begin();
    expect([next.link.state(), next.open.mock.lastCall?.[0].secret]).toEqual(['open', undefined]);
  });

  it('koppelt sich im Browser nie mit einem Umzugscode, denn den Link könnte ein Fremder schicken', async () => {
    for (const standalone of [false, undefined]) {
      if (standalone === false) iPhone(false);
      else vi.unstubAllGlobals();
      TestBed.resetTestingModule();
      const { link, open, load } = setUp();
      location.hash = moving;
      await link.begin();
      expect([load.mock.calls.length, link.installing(), location.hash]).toEqual([1, false, '']);
      expect(open).not.toHaveBeenCalled();
    }
  });

  it('nennt es beim Namen, wenn Handy und Rechner nicht zusammenpassen', async () => {
    const { link, open } = setUp(paired('A'));
    open.mockRejectedValueOnce(new Outdated('Der Rechner ist älter.'));
    await link.begin();
    expect([link.state(), link.message()]).toEqual(['outdated', 'Der Rechner ist älter.']);
  });

  it('warnt nicht, wenn es derselbe Rechner ist', async () => {
    const { link } = setUp(paired('A'));
    location.hash = code('A');
    await link.begin();
    expect([link.state(), link.offer()?.replaces]).toEqual(['confirm', false]);
  });
});
