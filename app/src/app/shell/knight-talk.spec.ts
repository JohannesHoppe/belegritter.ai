import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Books } from '../data/books';
import { RUNNING, connect, find, get, mount, overviewOf, settle } from '../testing';
import { UiToast } from '../ui/toast/ui-toast';
import { KnightClip } from './knight-clip';
import { CLIPS, KnightTalk } from './knight-talk';

@Component({
  imports: [KnightClip],
  template: `
    @if (talk.clip(); as clip) {
      <app-knight-clip [clip]="clip" />
    }
  `,
})
class Corner {
  readonly talk = inject(KnightTalk);
}
@Component({ template: '' })
class Page {}

async function open(address = '/', onPhone = false, inFront = true) {
  vi.spyOn(document, 'hasFocus').mockReturnValue(inFront);
  const server = connect('work', [], onPhone);
  TestBed.inject(Router).resetConfig([{ path: '**', component: Page }]);
  const fixture = await mount(Corner);
  const go = async (to: string) => {
    await TestBed.inject(Router).navigateByUrl(to);
    await settle(fixture);
  };
  await go(address);
  const click = async (testId: string) => {
    get(testId).click();
    await settle(fixture);
  };
  return { ...server, fixture, go, click, talk: TestBed.inject(KnightTalk) };
}

describe('Der Belegritter erklärt einen Bereich', () => {
  /** Was schon im Element steht, wenn es beginnt. */
  const ready: (string | boolean)[] = [];
  const play = vi.fn(function (this: HTMLMediaElement) {
    ready.push(this.muted, this.src);
    return Promise.resolve();
  });
  beforeEach(() => {
    localStorage.clear();
    play.mockClear();
    ready.length = 0;
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(play);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('beim ersten Öffnen von selbst und stumm, danach nur auf Wunsch und mit Ton', async () => {
    const { go, click, talk, fixture } = await open();
    // Sonst lässt ihn der Browser nicht von selbst beginnen.
    expect(ready).toEqual([true, expect.stringMatching(/clips\/gespraech\.mp4$/)]);
    await click('knight-close');
    await go('/regeln');
    await go('/');
    expect(find('knight-line')).toBeNull();

    talk.play();
    await settle(fixture);
    expect(document.querySelector('video')?.muted).toBe(false);
  });

  it('erklärt die Rückfragen erst, wenn eine wartet', async () => {
    const { serve, fixture } = await open('/rueckfragen');
    expect(find('knight-line')).toBeNull();
    serve('overview', overviewOf('work', 1));
    await settle(fixture);
    expect(find('knight-line')).not.toBeNull();
  });

  it('beginnt mit Ton von vorn', async () => {
    const { click } = await open();
    const film = document.querySelector('video');
    if (film) film.currentTime = 3;
    const shows = () =>
      find('knight-sound')?.querySelector('mat-icon')?.getAttribute('data-mat-icon-name');
    expect(shows()).toBe('volume_off');
    await click('knight-sound');
    expect([film?.currentTime, film?.muted, play.mock.calls.length]).toEqual([0, false, 2]);
    expect(shows()).toBe('volume_up');
    await click('knight-sound');
    expect([film?.muted, shows()]).toEqual([true, 'volume_off']);
  });

  it('nie, während etwas läuft, und hört auf, sobald etwas beginnt', async () => {
    const { events, fixture } = await open('/regeln');
    events.activity({ running: RUNNING });
    await TestBed.inject(Router).navigateByUrl('/');
    await settle(fixture);
    expect(find('knight-line')).toBeNull();
    events.activity({});
    await settle(fixture);
    expect(find('knight-line')).not.toBeNull();
    events.activity({ running: RUNNING });
    await settle(fixture);
    expect(find('knight-line')).toBeNull();
  });

  it('nie neben einem Fehler', async () => {
    const { go, fixture } = await open('/regeln');
    TestBed.inject(UiToast).error('Das ging nicht.');
    await go('/');
    await settle(fixture);
    expect(find('knight-line')).toBeNull();
  });

  it('ein Glücksmoment wartet, solange eine Warnung dasteht, und im Hintergrund beginnt nichts', async () => {
    TestBed.overrideProvider(CLIPS, { useValue: new Set(['erster-beleg']) });
    const { serve, fixture } = await open('/regeln', false, false);
    const warning = document.createElement('p');
    warning.setAttribute('role', 'alert');
    document.body.append(warning);
    serve('overview', { ...overviewOf('work', 0), done: { receipts: 1, transactions: 0 } });
    await settle(fixture);
    window.dispatchEvent(new Event('focus'));
    await settle(fixture);
    expect(find('knight-line')).toBeNull();
    warning.remove();
    serve('overview', { ...overviewOf('work', 0), done: { receipts: 2, transactions: 0 } });
    TestBed.inject(Books).receipts.failed.set(true);
    await settle(fixture);
    TestBed.inject(Books).receipts.failed.set(false);
    await settle(fixture);
    expect(find('knight-line')).not.toBeNull();
  });

  it('nie neben einer Liste, die nicht geladen werden konnte', async () => {
    const { go, fixture } = await open('/regeln');
    TestBed.inject(Books).receipts.failed.set(true);
    await go('/belege');
    await settle(fixture);
    expect(find('knight-line')).toBeNull();
  });

  it('beginnt nicht hinter einem offenen Dialog, sondern danach', async () => {
    const { go, fixture } = await open('/regeln');
    const dialog = TestBed.inject(MatDialog).open(Page);
    await go('/belege');
    expect(find('knight-line')).toBeNull();
    dialog.close();
    await vi.waitFor(async () => {
      await settle(fixture);
      expect(find('knight-line')).not.toBeNull();
    });
  });

  it('läuft auf „Rückfragen“ weiter, wenn die Übersicht neu lädt', async () => {
    const { serve, fixture, talk } = await open('/rueckfragen');
    talk.play();
    await settle(fixture);
    serve('overview', { ...overviewOf('work', 0), companyName: 'Neu GmbH' });
    await settle(fixture);
    expect(find('knight-line')).not.toBeNull();
  });

  it('verschwindet, wenn sich der Film nicht abspielen lässt', async () => {
    const { fixture } = await open();
    document.querySelector('video')?.dispatchEvent(new Event('error'));
    await settle(fixture);
    expect(find('knight-line')).toBeNull();
  });

  it('nicht mehr von selbst, wenn der Nutzer das nicht will', async () => {
    const { click } = await open();
    await click('knight-quiet');
    expect(find('knight-line')).toBeNull();
    expect(localStorage.getItem('knightQuiet')).toBe('1');
  });

  it('freut sich einmal über den ersten gebuchten Beleg, sobald nichts mehr läuft', async () => {
    TestBed.overrideProvider(CLIPS, { useValue: new Set(['erster-beleg']) });
    const { serve, events, fixture, click } = await open('/regeln');
    const booked = (receipts: number) => {
      serve('overview', { ...overviewOf('work', 0), done: { receipts, transactions: 0 } });
    };
    events.activity({ running: RUNNING });
    booked(1);
    await settle(fixture);
    expect(find('knight-line')).toBeNull();
    events.activity({});
    await settle(fixture);
    expect(ready).toEqual([true, expect.stringMatching(/clips\/erster-beleg\.mp4$/)]);

    await click('knight-close');
    booked(0);
    await settle(fixture);
    booked(1);
    await settle(fixture);
    expect(find('knight-line')).toBeNull();
  });

  it('freut sich, wenn nichts mehr offen ist, aber nicht beim Wechsel in die eigene Buchhaltung', async () => {
    TestBed.overrideProvider(CLIPS, { useValue: new Set(['alles-erledigt']) });
    const { serve, fixture } = await open('/regeln');
    const left = async (
      stage: 'work' | 'practice',
      transactions: number,
      transactionsRead = true,
    ) => {
      const open = { receipts: 0, questions: 0, transactions, left: 0 };
      serve('overview', { ...overviewOf(stage, 0), open, transactionsRead });
      await settle(fixture);
    };
    await left('practice', 0);
    expect(find('knight-line')).toBeNull();
    await left('practice', 1);
    await left('practice', 0, false);
    expect(find('knight-line')).toBeNull();
    await left('practice', 1);
    await left('practice', 0);
    expect(ready).toEqual([true, expect.stringMatching(/clips\/alles-erledigt\.mp4$/)]);
  });

  it('nicht am Handy', async () => {
    await open('/', true);
    expect(find('knight-line')).toBeNull();
  });
});
