import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import type { Step } from '@protocol';
import { RUNNING, connect, find, get, settle } from '../testing';
import { LivePanel } from './live-panel';

const step = (id: number, channel: Step['channel'], state: Step['state']): Step => ({
  id,
  channel,
  state,
  text: `Schritt ${id}`,
  at: '2026-03-12T18:00:00Z',
});

async function render() {
  const server = connect('work');
  const fixture = TestBed.createComponent(LivePanel);
  document.body.append(fixture.nativeElement);
  await fixture.whenStable();
  return { ...server, settle: () => settle(fixture) };
}

describe('Live-Spalte', () => {
  it('ist ruhig, solange nichts läuft, und zeigt dann keinen Stopp', async () => {
    await render();
    expect(find('live-quiet')).not.toBeNull();
    expect(find('stop')).toBeNull();
  });

  it('zeigt Schritte mit Ort, den neuesten oben, und das letzte Bild in seinem Seitenverhältnis', async () => {
    const { events, settle } = await render();
    const steps = [
      step(1, 'api', 'done'),
      step(2, 'local', 'failed'),
      step(3, 'browser', 'running'),
    ];
    events.activity({ running: RUNNING, browserOpen: true, steps });
    events.send({ type: 'frame', jpeg: 'QQ==', width: 1280, height: 800 });
    events.send({ type: 'frame', jpeg: 'Qg==', width: 1280, height: 800 });
    await settle();

    const rows = [...get('live-steps').querySelectorAll('li')];
    expect(rows.map((r) => r.dataset['channel'])).toEqual(['browser', 'local', 'api']);
    expect(rows[0]?.textContent).toContain('Schritt 3');
    expect(rows[0]?.textContent).toContain('Lexware-Fenster');

    const image = get<HTMLImageElement>('live-frame');
    expect(image.src).toBe('data:image/jpeg;base64,Qg==');
    expect([image.getAttribute('width'), image.getAttribute('height')]).toEqual(['1280', '800']);
    expect(image.alt).not.toBe('');
  });

  it('eine neue Aufgabe zeigt nicht das Bild der vorigen', async () => {
    const { events, live } = await render();
    events.activity({ running: RUNNING, browserOpen: true });
    events.send({ type: 'frame', jpeg: 'QQ==', width: 1280, height: 800 });
    events.activity({ running: { ...RUNNING, startedAt: '2026-03-12T19:00:00Z' } });
    expect(live.frame()).toBeNull();
  });

  it('sagt, wenn die Verbindung weg ist', async () => {
    const { events, settle } = await render();
    events.readyState = 0;
    events.onerror?.();
    await settle();
    expect(get('connection').textContent).toContain('Getrennt');
  });
});

describe('Stopp', () => {
  it('hält einmal an und sagt es sofort, bis die Aufgabe endet', async () => {
    const { events, http, settle } = await render();
    events.activity({ running: RUNNING });
    await settle();
    get('stop').click();
    await settle();

    const button = get<HTMLButtonElement>('stop');
    expect(button.textContent).toContain('Hält an');
    expect(button.disabled).toBe(true);
    http.expectOne({ method: 'POST', url: '/api/stop' }).flush(null);

    events.activity({});
    await settle();
    expect(find('stop')).toBeNull();
  });

  it('kommt der Stopp nicht an, lässt er sich noch einmal drücken', async () => {
    const { events, http, settle } = await render();
    events.activity({ running: RUNNING });
    await settle();
    get('stop').click();
    http.expectOne('/api/stop').flush(null, { status: 500, statusText: '' });
    await settle();
    expect(get<HTMLButtonElement>('stop').disabled).toBe(false);
  });
});
