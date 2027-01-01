import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { LexwareShown, Place, ShellWindow } from '@protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LexwareView } from '../data/lexware-view';
import { RUNNING, connect, find, get, settle } from '../testing';
import { UiBreakpoints } from '../ui/breakpoints';
import { Shell } from './shell';
import { ShellState } from './shell-state';

const HOME: LexwareShown = { host: 'app.lexware.de', title: 'Lexware', extra: false };

describe('Lexware im Fenster', () => {
  const places: (Place | null)[] = [];
  const closeExtra = vi.fn();
  let show: (shown: LexwareShown | null) => void = () => undefined;

  beforeEach(() => {
    places.length = 0;
    closeExtra.mockClear();
    localStorage.clear();
    const shell: ShellWindow = {
      place: (place) => places.push(place),
      closeExtra,
      picture: () => Promise.resolve('data:image/jpeg;base64,AA=='),
      onLexware: (tell) => {
        show = tell;
      },
    };
    vi.stubGlobal('belegritter', shell);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = () => undefined;
        disconnect = () => undefined;
      },
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    document.body.replaceChildren();
  });

  async function open(width: number, activity: Parameters<FakeActivity>[0] = {}) {
    vi.stubGlobal('innerWidth', width);
    const breakpoints = { phone: signal(width < 768), desktop: signal(width >= 1024) };
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: UiBreakpoints, useValue: breakpoints }],
    });
    const { events } = connect('work');
    const fixture = TestBed.createComponent(Shell);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    show(HOME);
    events.activity(activity);
    await settle(fixture);
    return { fixture, events, state: TestBed.inject(ShellState) };
  }
  type FakeActivity = ReturnType<typeof connect>['events']['activity'];

  it('ersetzt die Live-Spalte, sobald Lexware offen ist, und gibt sie danach zurück', async () => {
    const { fixture } = await open(1600);
    expect(get('lexware-host').textContent).toBe('app.lexware.de');
    expect(find('lexware-turn')).toBeNull();
    show(null);
    await settle(fixture);
    expect(find('lexware-place')).toBeNull();
  });

  it('sagt, wer gerade dran ist', async () => {
    const { fixture, events } = await open(1600, { running: RUNNING, lexware: 'works' });
    expect(get('lexware-turn').dataset['turn']).toBe('works');
    expect(get('stop').textContent).toContain('Anhalten');
    events.activity({ running: RUNNING, lexware: 'yours' });
    await settle(fixture);
    expect(get('lexware-turn').textContent).toContain('Du bist dran.');
  });

  it('merkt sich die Aufteilung und hält beide Seiten breit genug', async () => {
    const { state } = await open(1600);
    state.drag(1600 - 900);
    expect(state.lexwareWidth()).toBe(900);
    expect(Number(localStorage.getItem('lexwareShare'))).toBeCloseTo(900 / 1600);
    state.drag(0);
    expect(state.lexwareWidth()).toBe(1600 - 76 - 380);
    expect(state.rail()).toBe(true);
    state.drag(1590);
    expect(state.lexwareWidth()).toBe(640);
    expect(state.rail()).toBe(false);
    state.halve();
    expect(state.lexwareWidth()).toBe(800);
  });

  it('macht Lexware groß und holt den Belegritter wieder', async () => {
    const { fixture, state } = await open(1600);
    get<HTMLButtonElement>('lexware-full').click();
    await settle(fixture);
    expect(state.lexwareWidth()).toBe(1600 - 76);
    expect(find('divider')).toBeNull();
    get<HTMLButtonElement>('lexware-full').click();
    await settle(fixture);
    expect(find('divider')).not.toBeNull();
  });

  it('wechselt auf kleinem Platz zwischen Lexware und dem Belegritter', async () => {
    const { fixture, state } = await open(1000);
    expect(find('lexware-place')).toBeNull();
    state.setLive(true);
    await settle(fixture);
    expect(state.lexwareWidth()).toBe(1000);
    get<HTMLButtonElement>('live-close').click();
    await settle(fixture);
    expect(find('lexware-place')).toBeNull();
  });

  it('zeigt Lexware von selbst, wenn der Nutzer dort dran ist', async () => {
    await open(1000, { running: RUNNING, lexware: 'yours' });
    expect(find('lexware-place')).not.toBeNull();
  });

  it('kommt von einem Dokument mit einem Klick zu Lexware zurück', async () => {
    const { fixture } = await open(1600);
    show({ ...HOME, extra: true });
    await settle(fixture);
    get<HTMLButtonElement>('lexware-back').click();
    expect(closeExtra).toHaveBeenCalledOnce();
  });

  it('legt ein Bild an die Stelle von Lexware, solange ein Dialog offen ist', async () => {
    const { fixture } = await open(1600);
    const view = TestBed.inject(LexwareView);
    const place = { x: 800, y: 50, width: 700, height: 600 };
    view.hold(place);
    await settle(fixture);
    expect(places.at(-1)).toEqual(place);
    const backdrop = document.createElement('div');
    backdrop.className = 'cdk-overlay-dark-backdrop';
    document.body.append(backdrop);
    await vi.waitFor(() => expect(places.at(-1)).toBeNull());
    expect(view.picture()).toContain('data:image/jpeg');
    backdrop.remove();
    await vi.waitFor(() => expect(places.at(-1)).toEqual(place));
    expect(view.picture()).toBeNull();
  });
});
