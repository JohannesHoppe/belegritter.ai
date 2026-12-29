import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import type { ChatMessage, Step, Work } from '@protocol';
import { NO_CHAT, RUNNING, connect, find, get, settle } from '../testing';
import { LivePanel } from './live-panel';
import { ShellState } from './shell-state';

const step = (id: number, channel: Step['channel'], state: Step['state']): Step => ({
  id,
  channel,
  state,
  text: `Schritt ${id}`,
  at: '2026-03-12T18:00:00Z',
});

const work = (id: number, state: Work['state'], more: Partial<Work> = {}): Work => ({
  id,
  by: 'code',
  job: 'answer',
  title: `Aufgabe ${id}`,
  since: '2026-03-12T18:00:00Z',
  state,
  ...more,
});

async function render() {
  const server = connect('work');
  const fixture = TestBed.createComponent(LivePanel);
  document.body.append(fixture.nativeElement);
  await fixture.whenStable();
  return { ...server, settle: () => settle(fixture) };
}

describe('Live-Spalte', () => {
  it('als Schublade schließt sie sich, wenn der Weg ins Gespräch führt', async () => {
    const { events, http, settle } = await render();
    const shell = TestBed.inject(ShellState);
    history.replaceState(null, '', '/');
    shell.setLive(true);
    const asked: ChatMessage = {
      id: 7,
      at: '2026-03-12T18:00:00Z',
      by: 'ritter',
      text: 'Soll ich so buchen?',
      state: 'waiting',
    };
    events.send({ type: 'changed', what: ['chat'] });
    http.expectOne('/api/chat').flush({ ...NO_CHAT, messages: [asked], waiting: [asked] });
    await settle();
    expect(get('waiting').textContent).toContain('Soll ich so buchen?');
    expect(get('waiting-jump').textContent?.trim()).toBe('Zur Frage');
    get('waiting-jump').click();
    expect(shell.liveOpen()).toBe(shell.liveBeside());
  });

  it('ist ruhig, solange nichts läuft, und zeigt dann keinen Stopp', async () => {
    await render();
    expect(find('live-quiet')).not.toBeNull();
    expect(find('stop')).toBeNull();
  });

  it('zeigt Schritte mit Ort, den neuesten oben, und das letzte Bild in seinem Seitenverhältnis', async () => {
    const { events, settle } = await render();
    const steps = [step(1, 'api', 'done'), step(2, 'local', 'asks'), step(3, 'browser', 'running')];
    events.activity({ running: RUNNING, browserOpen: true, steps });
    events.send({ type: 'frame', jpeg: 'QQ==', width: 1280, height: 800 });
    events.send({ type: 'frame', jpeg: 'Qg==', width: 1280, height: 800 });
    await settle();

    const rows = [...get('live-steps').querySelectorAll('li')];
    expect(rows.map((r) => r.dataset['channel'])).toEqual(['browser', 'local', 'api']);
    expect(rows[0]?.textContent).toContain('Schritt 3');
    expect(rows[1]?.querySelector('[aria-label="Wartet auf dich"]')).not.toBeNull();
    expect(rows[0]?.textContent).toContain('Lexware-Fenster');

    const image = get<HTMLImageElement>('live-frame');
    expect(image.src).toBe('data:image/jpeg;base64,Qg==');
    expect([image.getAttribute('width'), image.getAttribute('height')]).toEqual(['1280', '800']);
    expect(image.alt).not.toBe('');
  });

  it('fasst Wiederholtes einer Aufgabe zusammen, Laufendes und andere Aufgaben bleiben einzeln', async () => {
    const { events, settle } = await render();
    const at = (id: number, text: string, task: number, state: Step['state'] = 'done'): Step => ({
      ...step(id, 'api', state),
      text,
      work: { id: task, by: 'code', title: `Aufgabe ${task}` },
    });
    events.activity({
      steps: [
        at(1, 'Ansehen', 1),
        at(2, 'Ansehen', 2),
        at(3, 'Laden', 2),
        at(4, 'Ansehen', 2),
        at(5, 'Laden', 2),
        at(6, 'Ansehen', 2, 'failed'),
        at(7, 'Ansehen', 2, 'running'),
      ],
    });
    await settle();
    const rows = [...get('live-steps').querySelectorAll('li')].map((r) => [
      r.dataset['state'],
      r.querySelector('.live-text')?.textContent?.replace(/\s+/g, ' ').trim(),
    ]);
    expect(rows).toEqual([
      ['running', 'Ansehen'],
      ['failed', 'Ansehen'],
      ['done', 'Laden 2-mal'],
      ['done', 'Ansehen 2-mal'],
      ['done', 'Ansehen'],
    ]);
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

describe('Aufgaben', () => {
  it('zeigt, wer woran arbeitet und was danach kommt, und nimmt Anstehendes einzeln zurück', async () => {
    const { events, http, settle } = await render();
    const agent = work(1, 'running', { by: 'agent', title: 'Denkt nach', model: 'Modell' });
    events.activity({
      running: RUNNING,
      works: [agent, work(2, 'running', { title: 'Angebot anlegen' }), work(3, 'queued')],
      browserOpen: true,
      steps: [
        { ...step(1, 'api', 'done'), work: { id: 2, by: 'code', title: 'Angebot anlegen' } },
        { ...step(2, 'browser', 'running'), work: { id: 2, by: 'code', title: 'Angebot anlegen' } },
        { ...step(3, 'cloud', 'running'), work: { id: 1, by: 'agent', title: 'Denkt nach' } },
      ],
    });
    events.send({ type: 'frame', jpeg: 'QQ==', width: 1280, height: 800 });
    await settle();

    expect(get('works-now').textContent).toContain('KI-Agent mit Modell');
    expect(get('works-now').textContent).toContain('Fester Ablauf');
    expect(get('works-next').textContent).toContain('Aufgabe 3');
    expect(get('frame-task').textContent).toContain('Angebot anlegen');
    const tasks = [...document.querySelectorAll('[data-testid="step-task"]')];
    expect(tasks.map((t) => t.textContent?.trim())).toEqual(['Denkt nach', 'Angebot anlegen']);
    get('work-withdraw').click();
    http.expectOne({ method: 'POST', url: '/api/stop?work=3' }).flush(null);
  });

  it('sammelt offene Fragen, auch solche, die im Gespräch noch nicht geladen sind', async () => {
    const { events, http, settle } = await render();
    events.send({ type: 'changed', what: ['chat'] });
    const waiting = [7, 9].map((id) => ({
      id,
      at: '2026-03-12T18:00:00Z',
      by: 'ritter' as const,
      text: `Frage ${id}`,
      state: 'waiting' as const,
      yes: 'Machen',
    }));
    http.expectOne('/api/chat').flush({ ...NO_CHAT, waiting });
    events.activity({ running: RUNNING, works: [work(1, 'running')] });
    await settle();
    expect(get('waiting').textContent).toContain('Frage 7');
    expect(get('waiting').textContent).toContain('Frage 9');

    // Auch während etwas läuft: Das Freigegebene stellt sich an.
    get('chat-yes').click();
    get('chat-yes').click();
    await settle();
    expect(find('waiting')?.textContent ?? '').not.toContain('Frage 7');
    http.expectOne('/api/chat/7');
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
    http.expectOne({ method: 'POST', url: '/api/pause' }).flush(null);

    events.activity({ paused: true, works: [work(2, 'queued')] });
    await settle();
    expect(find('stop')).toBeNull();
    expect(get('live-now').textContent).toContain('Angehalten');
    get('resume').click();
    http.expectOne({ method: 'POST', url: '/api/resume' }).flush(null);
    get('discard').click();
    http.expectOne({ method: 'POST', url: '/api/stop' }).flush(null);

    events.activity({});
    await settle();
    expect(find('live-now')).toBeNull();
  });

  it('kommt der Stopp nicht an, lässt er sich noch einmal drücken', async () => {
    const { events, http, settle } = await render();
    events.activity({ running: RUNNING });
    await settle();
    get('stop').click();
    http.expectOne('/api/pause').flush(null, { status: 500, statusText: '' });
    await settle();
    expect(get<HTMLButtonElement>('stop').disabled).toBe(false);
  });
});
