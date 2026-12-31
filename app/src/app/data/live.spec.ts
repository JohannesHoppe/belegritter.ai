import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Job } from '@protocol';
import { TestBed } from '@angular/core/testing';
import { RUNNING, connect } from '../testing';
import { UiToast } from '../ui/toast/ui-toast';
import { JOBS } from './jobs';
import type { Live } from './live';

const jobs = Object.keys(JOBS) as Job[];
const blockedJobs = (live: { blocked(job: Job): string }) => jobs.filter((j) => live.blocked(j));

const payment = { id: 'u1', match: { sure: false, message: 'Passt zu Turmfunk.' } };

describe('Sperren', () => {
  it('nur lesen: genau die schreibenden Aufgaben sind gesperrt, mit Begründung', () => {
    const { live } = connect('read');
    expect(blockedJobs(live)).toEqual([
      'uploadReceipts',
      'bookReceipts',
      'fetchFromBank',
      'linkTransactions',
      'reviewBookings',
      'exportMonth',
    ]);
    expect(live.blocked('bookReceipts')).toContain('nur ansieht');
  });

  it('mitarbeiten: nichts ist gesperrt, solange nichts läuft', () => {
    expect(blockedJobs(connect('work').live)).toEqual([]);
  });

  it('läuft etwas, ist alles gesperrt', () => {
    const { live, events } = connect('work');
    events.activity({ running: RUNNING });
    expect(blockedJobs(live)).toEqual(jobs);
    events.activity({});
    expect(blockedJobs(live)).toEqual([]);
  });

  it('eine Antwort aus einem anderen Fenster sperrt und lässt sich anhalten', () => {
    const { live, http, events } = connect('work');
    events.activity({ running: { ...RUNNING, job: 'answer' } });
    expect(live.title()).toBe('Deine Antwort wird erledigt');
    expect(blockedJobs(live)).toEqual(jobs);
    void live.stop();
    http.expectOne('/api/pause');
    expect(live.stopping()).toBe(true);
  });

  it('eine gesperrte Aufgabe wird auch per Code nicht gestartet', async () => {
    const { live, http } = connect('read');
    await live.start('bookReceipts');
    http.expectNone('/api/jobs');
  });

  it('schon beim Starten ist alles gesperrt, nach einer Absage wieder frei', async () => {
    const { live, http } = connect('work');
    const started = live.start('previewReceipts');
    expect(blockedJobs(live)).toEqual(jobs);
    const request = http.expectOne('/api/jobs');
    expect(request.request.body).toEqual({ job: 'previewReceipts' });
    request.flush(
      { code: 'busy', message: 'Es läuft schon etwas.' },
      { status: 409, statusText: '' },
    );
    await started;
    expect(blockedJobs(live)).toEqual([]);
  });
});

describe('Was in Lexware etwas ändert', () => {
  it('geht bei „Nur ansehen“ auch per Code nicht hinaus', async () => {
    const { live, http } = connect('read');
    expect(await live.answer(1, { answer: 'book' })).toBe(false);
    expect(await live.confirmTransaction(payment)).toBe(false);
    expect(await live.remind('r1')).toBe(false);
    http.verify();
  });

  it('eine Frage selbst zu übernehmen ändert nichts und geht deshalb immer', () => {
    const { live, http } = connect('read');
    void live.answer(1, { answer: 'leave' });
    expect(http.expectOne('/api/questions/1').request.body).toEqual({ answer: 'leave' });
  });
});

describe('Eine Absage des Servers', () => {
  const refused = { code: 'x', message: 'Lexware antwortet nicht.' };

  it.each([
    ['Aufgabe', '/api/jobs', (live: Live) => live.start('bookReceipts')],
    ['Rückfrage', '/api/questions/1', (live: Live) => live.answer(1, { answer: 'book' })],
    ['Umsatz', '/api/transactions/u1', (live: Live) => live.confirmTransaction(payment)],
    ['Erinnerung', '/api/reminders/r1', (live: Live) => live.remind('r1')],
    ['Gespräch', '/api/chat/7', (live: Live) => live.answerChat(7, true)],
  ])('%s: der Nutzer liest den Grund', async (_name, url, act) => {
    const { live, http } = connect('work');
    const error = vi.spyOn(TestBed.inject(UiToast), 'error');
    const acted = act(live);
    http.expectOne((r) => r.url === url).flush(refused, { status: 409, statusText: '' });
    await acted;
    expect(error).toHaveBeenCalledExactlyOnceWith(refused.message);
  });

  it('Stopp: der Nutzer liest den Grund', async () => {
    const { live, http, events } = connect('work');
    const error = vi.spyOn(TestBed.inject(UiToast), 'error');
    events.activity({ running: RUNNING });
    const stopped = live.stop();
    http.expectOne('/api/pause').flush(refused, { status: 409, statusText: '' });
    await stopped;
    expect(error).toHaveBeenCalledExactlyOnceWith(refused.message);
    expect(live.stopping()).toBe(false);
  });
});

describe('Ergebnis', () => {
  const step = (state: 'done' | 'failed') => ({
    id: 1,
    at: '2026-03-12T18:01:00Z',
    channel: 'local' as const,
    text: 'Die Bank antwortet nicht.',
    state,
  });

  it.each([
    ['fetchFromBank', 'failed', 1],
    ['fetchFromBank', 'done', 0],
    ['round', 'failed', 0],
  ] as const)('%s endet mit %s: %i Meldung', (job, state, count) => {
    const { events } = connect('work');
    const error = vi.spyOn(TestBed.inject(UiToast), 'error');
    events.activity({ running: { ...RUNNING, job } });
    events.activity({ steps: [step(state)] });
    events.activity({ steps: [step(state)] });
    expect(error).toHaveBeenCalledTimes(count);
  });

  it('eine gesperrte Antwort nennt den Grund, statt wortlos zu verpuffen', async () => {
    const { live, events } = connect('work');
    const error = vi.spyOn(TestBed.inject(UiToast), 'error');
    events.activity({ running: RUNNING });
    expect(await live.settleEntry(1, true)).toBe(false);
    expect(error).toHaveBeenCalledOnce();
  });
});

describe('Verbindung', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('getrennt: gesperrt, bis der Browser selbst neu verbunden ist, dann neu geladen', () => {
    const { live, http, events, sources } = connect('work');
    events.readyState = 0;
    events.onerror?.();
    expect(live.connection()).toBe('lost');
    expect(blockedJobs(live)).toEqual(jobs);
    vi.advanceTimersByTime(10_000);
    expect(sources).toHaveLength(1);

    events.onopen?.();
    expect(live.connection()).toBe('open');
    http.expectOne('/api/overview');
  });

  it('endgültig geschlossen: die Oberfläche öffnet den Strom selbst neu', () => {
    const { events, sources } = connect('work');
    events.readyState = 2;
    events.onerror?.();
    vi.advanceTimersByTime(2000);
    expect(sources).toHaveLength(2);
    expect(events.closed).toBe(true);
  });

  it('am Handy: immer seltener, im Hintergrund gar nicht, und sofort, wenn der Nutzer zurückkommt', () => {
    const seen = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    try {
      const { sources } = connect('work', [], true);
      const fail = () => {
        const last = sources.at(-1);
        if (!last || last.readyState === 2) return;
        last.readyState = 2;
        last.onerror?.();
      };
      for (let s = 0; s < 600; s++) {
        fail();
        vi.advanceTimersByTime(1000);
      }
      expect(sources.length).toBeGreaterThan(10);
      expect(sources.length).toBeLessThan(40);

      // Hielt sie eine Weile, wartet es nach dem nächsten Abbruch wieder kurz.
      vi.advanceTimersByTime(40_000);
      sources.at(-1)?.onopen?.();
      vi.advanceTimersByTime(20_000);
      const steady = sources.length;
      fail();
      vi.advanceTimersByTime(3000);
      expect(sources).toHaveLength(steady + 1);

      seen.mockReturnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
      fail();
      const before = sources.length;
      vi.advanceTimersByTime(10 * 60_000);
      expect(sources).toHaveLength(before);

      seen.mockReturnValue('visible');
      document.dispatchEvent(new Event('visibilitychange'));
      expect(sources).toHaveLength(before + 1);
    } finally {
      seen.mockRestore();
    }
  });
});

describe('Nachladen', () => {
  it('lädt nur, was sich geändert hat, und fasst Wünsche während des Ladens zusammen', () => {
    const { http, events } = connect('work');
    for (let i = 0; i < 3; i++) events.send({ type: 'changed', what: ['log'] });
    http.expectOne('/api/log').flush([]);
    http.expectOne('/api/log').flush([]);
    http.verify();
  });

  it('nach einem Fehler bleiben die alten Daten stehen', () => {
    const { http, events, books } = connect('work');
    events.send({ type: 'changed', what: ['overview'] });
    http.expectOne('/api/overview').flush(null, { status: 500, statusText: '' });
    expect(books.overview.failed()).toBe(true);
    expect(books.overview.value()?.companyName).toBe('Elektro Markus');
  });
});

it('das Ja zu einem Umsatz nennt, was dabei zu lesen war', () => {
  const { live, http } = connect('work');
  void live.confirmTransaction(payment);
  expect(http.expectOne('/api/transactions/u1').request.body).toEqual({
    shown: 'Passt zu Turmfunk.',
  });
});
