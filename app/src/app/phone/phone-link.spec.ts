import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Pair, PhoneLine } from '../../../../src/remote/phone';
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

  it('warnt nicht, wenn es derselbe Rechner ist', async () => {
    const { link } = setUp(paired('A'));
    location.hash = code('A');
    await link.begin();
    expect([link.state(), link.offer()?.replaces]).toEqual(['confirm', false]);
  });
});
