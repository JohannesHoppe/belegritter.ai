import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Outdated, type Pair, type PhoneLine } from '../../../../src/remote/phone';
import { OPEN_LINE, PhoneLink } from './phone-link';
import { PhoneStore, type Paired } from './phone-store';

const code = (sign: string) => `#${sign.repeat(43)}.${sign.repeat(87)}.${sign.repeat(43)}`;
const paired = (sign: string): Paired => ({
  computer: { room: sign.repeat(43), shared: sign.repeat(87) },
  own: {} as Pair,
});

function setUp(before?: Paired) {
  let kept = before;
  const open = vi.fn<typeof PhoneLine.open>(() => Promise.resolve({} as PhoneLine));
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
    ],
  });
  // Der Testlauf selbst steckt in einem Rahmen.
  const view = TestBed.inject(DOCUMENT).defaultView;
  vi.spyOn(view as Window, 'top', 'get').mockReturnValue(view as WindowProxy);
  return { link: TestBed.inject(PhoneLink), open, store, kept: () => kept };
}

describe('Koppeln am Handy', () => {
  afterEach(() => {
    location.hash = '';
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
      const { link, open } = setUp(paired('A'));
      open.mockRejectedValue(new Error('Der Rechner ist aus.'));
      await link.begin();
      expect([link.state(), open.mock.calls.length]).toEqual(['away', 1]);
      await vi.advanceTimersByTimeAsync(10_000);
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
  const iPhone = (standalone: boolean, held = '') => {
    const clipboard = {
      writeText: vi.fn((text: string) => {
        held = text;
        return Promise.resolve();
      }),
      readText: vi.fn(() => Promise.resolve(held)),
    };
    vi.stubGlobal(
      'navigator',
      Object.create(navigator, {
        standalone: { value: standalone },
        clipboard: { value: clipboard },
        storage: { value: undefined },
        userAgent: { value: 'iPhone' },
      }),
    );
    return clipboard;
  };

  it('nimmt den QR-Code am iPhone mit zum Startbildschirm und koppelt im Browser nichts', async () => {
    const clipboard = iPhone(false);
    const { link, open } = setUp();
    location.hash = code('B');
    await link.begin();
    clipboard.writeText.mockRejectedValueOnce(new DOMException('Not allowed.'));
    await link.copy();
    expect([link.iPhone, link.state(), !!link.message()]).toEqual(['browser', 'confirm', true]);
    await link.copy();
    expect([link.state(), link.offer()]).toEqual(['copied', undefined]);
    expect(clipboard.writeText.mock.lastCall?.[0]).toBe(document.baseURI + code('B'));
    expect(open).not.toHaveBeenCalled();
  });

  it('setzt ihn dort ein und fragt trotzdem erst', async () => {
    const clipboard = iPhone(true, 'Einkaufszettel');
    const { link, open, kept } = setUp();
    await link.begin();
    await link.paste();
    expect([link.iPhone, link.state()]).toEqual(['app', 'new']);
    expect(link.message()).toContain('Ich finde keinen Code.');
    clipboard.readText.mockRejectedValueOnce(new DOMException('Not allowed.'));
    await link.paste();
    expect(link.message()).toContain('Ich durfte den Code nicht lesen.');

    clipboard.readText.mockResolvedValueOnce(`https://example.com/app/${code('B')}\n`);
    await link.paste();
    expect([link.state(), link.message()]).toEqual(['confirm', '']);
    expect(open).not.toHaveBeenCalled();
    await link.accept();
    expect([link.state(), kept()?.computer]).toEqual(['open', paired('B').computer]);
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
