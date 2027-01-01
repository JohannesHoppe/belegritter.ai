import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { connect, get, mount, settle } from '../testing';
import { Shell } from './shell';

describe('Rahmen', () => {
  afterEach(() => document.body.replaceChildren());

  it('sagt in der Kopfzeile, wenn die Verbindung weg ist', async () => {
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
    connect(stage);
    await mount(Shell);
    const switches = document.querySelectorAll('[data-testid="mode-switch"]');
    expect(switches.length).toBe(1);
    expect(switches[0]?.textContent).toContain(label);
    expect(get('stage').hidden).toBe(!bar);
  });
});
