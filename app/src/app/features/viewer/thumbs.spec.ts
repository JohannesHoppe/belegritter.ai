import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RUNNING, connect } from '../../testing';
import { ShowButton } from './show-button';
import { DRAW_THUMB, Thumbs } from './thumbs';

const wait = () => new Promise((resolve) => setTimeout(resolve, 5));
const picture = new Blob(['x'], { type: 'image/jpeg' });

describe('Vorschaubilder', () => {
  function setUp() {
    const draw = vi.fn(async () => 'data:image/jpeg;base64,eA==');
    TestBed.configureTestingModule({ providers: [{ provide: DRAW_THUMB, useValue: draw }] });
    const server = connect('read');
    return { ...server, draw, thumbs: TestBed.inject(Thumbs) };
  }
  const path = (id: string) => `/api/documents/${id}?file=0`;

  it('holt eines nach dem anderen und jedes nur einmal', async () => {
    const { http, thumbs, draw } = setUp();
    thumbs.want('a');
    thumbs.want('b');
    http.expectNone(path('b'));
    http.expectOne(path('a')).flush(picture);
    await wait();
    expect(thumbs.of('a')().state).toBe('ready');
    http.expectOne(path('b')).flush(picture);
    await wait();
    thumbs.want('a');
    http.expectNone(path('a'));
    expect(draw).toHaveBeenCalledTimes(2);
  });

  it('lässt aus, was nicht mehr zu sehen ist', async () => {
    const { http, thumbs } = setUp();
    thumbs.want('a');
    thumbs.want('b');
    thumbs.want('c');
    thumbs.drop('b');
    http.expectOne(path('a')).flush(picture);
    await wait();
    http.expectNone(path('b'));
    http.expectOne(path('c'));
  });

  it('wartet, solange eine Aufgabe läuft', async () => {
    const { http, thumbs, events } = setUp();
    events.activity({ running: RUNNING });
    thumbs.want('a');
    TestBed.tick();
    http.expectNone(path('a'));
    events.activity({});
    TestBed.tick();
    http.expectOne(path('a'));
  });

  it('fragt nicht noch einmal nach einem Beleg ohne Blatt und macht mit dem nächsten weiter', async () => {
    const { http, thumbs } = setUp();
    thumbs.want('a');
    thumbs.want('b');
    http.expectOne(path('a')).flush(new Blob(['{}']), { status: 409, statusText: 'Conflict' });
    await wait();
    expect(thumbs.of('a')().state).toBe('none');
    http.expectOne(path('b'));
    thumbs.want('a');
    http.expectNone(path('a'));
  });
});

describe('Bild an einer Zeile', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    TestBed.inject(MatDialog).closeAll();
  });

  it('erscheint, sobald die Zeile zu sehen ist, und öffnet den Beleg im Großen', async () => {
    let appear = () => {};
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(tell: (entries: { isIntersecting: boolean }[]) => void) {
          appear = () => tell([{ isIntersecting: true }]);
        }
        observe(): void {}
        disconnect(): void {}
      },
    );
    TestBed.configureTestingModule({
      providers: [{ provide: DRAW_THUMB, useValue: async () => 'data:image/jpeg;base64,eA==' }],
    });
    const { http } = connect('read');
    const fixture = TestBed.createComponent(ShowButton);
    fixture.componentRef.setInput('what', { kind: 'document', id: 'b1', label: 'Turmfunk' });
    await fixture.whenStable();
    http.expectNone('/api/documents/b1?file=0');
    appear();
    http.expectOne('/api/documents/b1?file=0').flush(picture);
    await wait();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('[data-testid=thumb-image]')).not.toBeNull();
    const button = element.querySelector<HTMLButtonElement>('[data-testid=show]');
    expect(button?.getAttribute('aria-label')).toBe('Ansehen: Turmfunk');
    button?.click();
    await vi.waitFor(() => http.expectOne('/api/documents/b1'));
  });
});
