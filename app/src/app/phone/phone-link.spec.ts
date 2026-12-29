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
  return { link: TestBed.inject(PhoneLink), open, kept: () => kept };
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

  it('warnt nicht, wenn es derselbe Rechner ist', async () => {
    const { link } = setUp(paired('A'));
    location.hash = code('A');
    await link.begin();
    expect([link.state(), link.offer()?.replaces]).toEqual(['confirm', false]);
  });
});
