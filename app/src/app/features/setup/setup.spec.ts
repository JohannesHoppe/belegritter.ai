import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import type { Setup } from '@protocol';
import { App } from '../../app';
import { EVENT_SOURCE } from '../../data/api';
import { RESTART } from '../../data/connection';
import { FakeEvents, find, get, settle } from '../../testing';
import { provideUiIcons } from '../../ui/icons';

async function start(setup: Setup) {
  let opened = 0;
  let restarted = 0;
  let events: FakeEvents | undefined;
  TestBed.configureTestingModule({
    providers: [
      provideUiIcons(),
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: RESTART, useValue: () => restarted++ },
      {
        provide: EVENT_SOURCE,
        useValue: () => {
          opened++;
          events = new FakeEvents();
          return events as unknown as EventSource;
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(App);
  const http = TestBed.inject(HttpTestingController);
  await fixture.whenStable();
  expect(find('setup-loading')).not.toBeNull();
  http.expectOne('/api/setup').flush(setup);
  await settle(fixture);
  const enter = async (key: string) => {
    const field = get<HTMLInputElement>('setup-key');
    field.value = key;
    field.dispatchEvent(new Event('input'));
    get('setup-connect').click();
    await fixture.whenStable();
  };
  return {
    fixture,
    http,
    enter,
    restarted: () => restarted,
    open: () => events?.onopen?.(),
    opened: () => opened,
  };
}

describe('Einrichtung', () => {
  it('verbindet mit dem eingegebenen Schlüssel und zeigt dann erst die Anwendung', async () => {
    const { fixture, http, enter, opened } = await start({ state: 'missing' });
    expect(find('stage')).toBeNull();
    expect(opened()).toBe(0);

    await enter('  erfundener-schluessel ');
    const request = http.expectOne('/api/setup');
    expect(request.request.body).toEqual({ key: 'erfundener-schluessel' });
    request.flush({ state: 'ready' });
    await settle(fixture);
    expect(find('stage')).not.toBeNull();
    expect(find('setup-form')).toBeNull();
    expect(opened()).toBe(1);
  });

  it('lässt nach einer Ablehnung den Schlüssel stehen und nennt den Grund', async () => {
    const { fixture, http, enter } = await start({ state: 'missing' });
    await enter('erfundener-schluessel');
    http
      .expectOne('/api/setup')
      .flush(
        { code: 'key', message: 'Lexware kennt diesen Schlüssel nicht.' },
        { status: 409, statusText: '' },
      );
    await settle(fixture);
    expect(get('setup-error').textContent).toContain('kennt diesen Schlüssel nicht');
    expect(get<HTMLInputElement>('setup-key').value).toBe('erfundener-schluessel');
  });

  it('öffnet den Übungsbetrieb ohne Schlüssel und lädt beim Verlassen neu', async () => {
    const { fixture, http, restarted, open } = await start({ state: 'missing' });
    get('setup-practice').click();
    await fixture.whenStable();
    const request = http.expectOne('/api/setup');
    expect(request.request.body).toEqual({ practice: true });
    request.flush({ state: 'ready', practice: true });
    await settle(fixture);
    open();
    http.expectOne('/api/overview').flush({
      stage: 'practice',
      companyName: 'Elektro Ritterberg',
      signedIn: 'unknown',
      canRead: true,
      open: { receipts: 6, questions: 0, transactions: 0 },
      done: { receipts: 0, transactions: 0 },
      missing: [],
    });
    await settle(fixture);
    get('practice-leave').click();
    const leave = http.expectOne('/api/setup');
    expect(leave.request.body).toEqual({ practice: false });
    leave.flush({ state: 'missing' });
    await settle(fixture);
    expect(restarted()).toBe(1);
  });

  it('schickt nichts ab, was kein Schlüssel sein kann', async () => {
    const { http, enter } = await start({ state: 'missing' });
    await enter('zwei Wörter und mehr');
    http.expectNone('/api/setup');
  });

  it('versucht es ohne neue Eingabe noch einmal, wenn Lexware nicht zu erreichen war', async () => {
    const { fixture, http } = await start({ state: 'failed', message: 'Kein Internet.' });
    expect(get('setup-error').textContent).toContain('Kein Internet.');
    get('setup-retry').click();
    await fixture.whenStable();
    const request = http.expectOne('/api/setup');
    expect(request.request.body).toEqual({});
    request.flush({ state: 'ready' });
    await settle(fixture);
    expect(find('stage')).not.toBeNull();
  });
});
