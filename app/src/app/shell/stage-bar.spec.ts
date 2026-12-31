import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { connect, find, get, overviewOf, settle } from '../testing';
import { UiToast } from '../ui/toast/ui-toast';
import { StageBar } from './stage-bar';
import { StageSwitch } from './stage-switch';

async function render(stage: 'practice' | 'read' | 'work') {
  const server = connect(stage);
  // Beim Arbeiten gibt es kein Band, dann steht der Schalter allein in der Kopfzeile.
  const fixture = TestBed.createComponent<unknown>(stage === 'work' ? StageSwitch : StageBar);
  document.body.append(fixture.nativeElement);
  await fixture.whenStable();
  const click = async (testId: string) => {
    get(testId).click();
    await settle(fixture);
  };
  return { ...server, fixture, click };
}

describe('Nur ansehen und Arbeiten', () => {
  it('fragt vor dem Arbeiten nach und nennt den Betrieb', async () => {
    const { http, fixture, click } = await render('read');
    expect(get('stage-name').textContent).toBe('Nur ansehen');
    await click('mode-switch');
    expect(document.querySelector('mat-dialog-container')?.textContent).toContain('Elektro Markus');
    http.expectNone('/api/mode');
    await click('confirm-ok');
    const request = await vi.waitFor(() => http.expectOne('/api/mode'));
    expect(request.request.body).toEqual({ mode: 'work' });
    request.flush(null);
    await settle(fixture);
    http.expectOne('/api/overview').flush(overviewOf('work'));
    await settle(fixture);
    expect(find('stage-name')).toBeNull();
    expect((fixture.nativeElement as HTMLElement).hidden).toBe(true);
  });

  it('zeigt die neue Stufe auch, wenn das Nachladen scheitert', async () => {
    const { http, fixture, click } = await render('work');
    await click('mode-switch');
    http.expectOne('/api/mode').flush(null);
    await settle(fixture);
    http.expectOne('/api/overview').flush({}, { status: 500, statusText: '' });
    await settle(fixture);
    expect(get('mode-switch').textContent.trim()).toBe('Arbeiten lassen');
  });

  it('geht ohne Nachfrage zurück, aber nicht mitten in einer Aufgabe', async () => {
    const { http, events, fixture, click } = await render('work');
    events.activity({ running: { job: 'bookReceipts', startedAt: '', stopping: false } });
    await settle(fixture);
    expect(get<HTMLButtonElement>('mode-switch').disabled).toBe(true);
    expect(get('mode-switch').title).toContain('Es läuft schon etwas');
    events.activity({ paused: true });
    await settle(fixture);
    expect(get('mode-switch').title).toContain('Drück auf Weiter');
    events.activity({});
    await settle(fixture);
    await click('mode-switch');
    expect(http.expectOne('/api/mode').request.body).toEqual({ mode: 'read' });
  });

  it('lässt sich die Übung nicht beenden, liest der Nutzer den Grund', async () => {
    const { http, fixture, click } = await render('practice');
    const error = vi.spyOn(TestBed.inject(UiToast), 'error');
    await click('practice-leave');
    http
      .expectOne((r) => r.method === 'POST')
      .flush({ code: 'x', message: 'Das ging nicht.' }, { status: 500, statusText: '' });
    await settle(fixture);
    expect(error).toHaveBeenCalledExactlyOnceWith('Das ging nicht.');
  });

  it('hat im Übungsbetrieb nichts umzuschalten', async () => {
    await render('practice');
    expect(find('mode-switch')).toBeNull();
  });
});
