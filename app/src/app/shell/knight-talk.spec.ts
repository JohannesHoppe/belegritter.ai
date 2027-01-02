import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RUNNING, connect, find, get, mount, settle } from '../testing';
import { UiToast } from '../ui/toast/ui-toast';
import { KnightClip } from './knight-clip';
import { KnightTalk } from './knight-talk';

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

async function open(address = '/', onPhone = false) {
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

  it('beginnt mit Ton von vorn', async () => {
    const { click } = await open();
    const film = document.querySelector('video');
    if (film) film.currentTime = 3;
    await click('knight-sound');
    expect([film?.currentTime, film?.muted, play.mock.calls.length]).toEqual([0, false, 2]);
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

  it('nicht mehr von selbst, wenn der Nutzer das nicht will', async () => {
    const { click } = await open();
    await click('knight-quiet');
    expect(find('knight-line')).toBeNull();
    expect(localStorage.getItem('knightQuiet')).toBe('1');
  });

  it('nicht am Handy', async () => {
    const { talk } = await open('/', true);
    expect([talk.area(), talk.clip()]).toEqual([null, null]);
  });
});
