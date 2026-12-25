import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Job } from '@protocol';
import { RUNNING, connect } from '../testing';
import { JOBS } from './jobs';

const jobs = Object.keys(JOBS) as Job[];
const blockedJobs = (live: { blocked(job: Job): string }) => jobs.filter((j) => live.blocked(j));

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
    http.expectOne('/api/stop');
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
    expect(books.overview.value()?.companyName).toBe('Elektro Ritterberg');
  });
});
