import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Step } from '@protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { RUNNING, connect, get, settle } from '../testing';
import { LiveAnnouncer } from './live-announcer';
import { Shell } from './shell';

describe('Rahmen', () => {
  afterEach(() => document.body.replaceChildren());

  it('sagt in der Kopfzeile, wenn die Verbindung weg ist', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const { events } = connect('work');
    const fixture = TestBed.createComponent(Shell);
    document.body.append(fixture.nativeElement);
    fixture.componentInstance.state.setLive(false);
    await settle(fixture);
    expect(get('live-toggle').textContent.trim()).toBe('Live');
    events.readyState = 0;
    events.onerror?.();
    await settle(fixture);
    expect(get('live-toggle').textContent.trim()).toBe('Getrennt');
  });

  it.each([
    ['work', 'Nur ansehen', false],
    ['read', 'Arbeiten lassen', true],
  ] as const)('hat bei %s genau einen Schalter: %s', async (stage, label, bar) => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    connect(stage);
    const fixture = TestBed.createComponent(Shell);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    const switches = document.querySelectorAll('[data-testid="mode-switch"]');
    expect(switches.length).toBe(1);
    expect(switches[0]?.textContent).toContain(label);
    expect(get('stage').hidden).toBe(!bar);
  });

  it.each([
    ['done', 'Fertig. Beleg buchen'],
    ['failed', 'Fertig. Fehlgeschlagen: Beleg buchen'],
  ] as const)('sagt am Ende laut an: %s', async (state, text) => {
    const { events } = connect('work');
    const step: Step = {
      id: 1,
      channel: 'api',
      state,
      text: 'Beleg buchen',
      at: RUNNING.startedAt,
    };
    events.activity({ steps: [step] });
    const fixture = TestBed.createComponent(LiveAnnouncer);
    await settle(fixture);
    expect((fixture.nativeElement as HTMLElement).textContent.trim()).toBe(text);
  });
});
