import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import type { AiChoices, AssistantSetup, BusinessInfo, Setup } from '@protocol';
import { App } from '../../app';
import { EVENT_SOURCE } from '../../data/api';
import { LOOK_AGAIN_MS, RESTART } from '../../data/connection';
import { FakeEvents, find, get, settle } from '../../testing';
import { provideUiIcons } from '../../ui/icons';

const ON: AssistantSetup = {
  state: 'on',
  provider: 'mistral',
  modelId: 'm',
  model: 'Mistral',
  company: 'Mistral',
  spent: 0,
};

const CHOICES: AiChoices = {
  cloud: [
    {
      id: 'mistral',
      name: 'Mistral',
      place: 'in Frankreich',
      country: 'fr',
      way: [],
      data: 'Trainiert nicht.',
      contract: 'https://avv.example',
      models: [{ id: 'm', name: 'M' }],
    },
  ],
  local: [],
};

const TOLD: BusinessInfo = {
  trades: ['laden'],
  text: '',
  choices: [
    { id: 'laden', name: 'Laden' },
    { id: 'friseur', name: 'Friseur' },
  ],
};

async function start(setup: Setup, assistant: AssistantSetup = ON, business: BusinessInfo = TOLD) {
  let opened = 0;
  let restarted = 0;
  let events: FakeEvents | undefined;
  TestBed.configureTestingModule({
    providers: [
      provideUiIcons(),
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: LOOK_AGAIN_MS, useValue: 5 },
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
  await vi.waitFor(() => expect(find('setup-loading')).not.toBeNull());
  http.expectOne('/api/setup').flush(setup);
  await settle(fixture);
  if (setup.state === 'missing') {
    http.expectOne('/api/assistant').flush(assistant);
    http.expectOne('/api/business').flush(business);
  }
  await vi.waitFor(() => expect(find('setup-loading')).toBeNull());
  const told = business.trades.length > 0 || business.text !== '';
  if (assistant.state === 'off' && setup.state === 'missing' && !setup.message && told)
    (await vi.waitFor(() => http.expectOne('/api/providers'))).flush(CHOICES);
  await settle(fixture);
  const enter = async (key: string) => {
    find('setup-by-hand')?.click();
    await fixture.whenStable();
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
      open: { receipts: 6, questions: 0, transactions: 0, left: 0 },
      done: { receipts: 0, transactions: 0, left: 0 },
      missing: [],
      paidTwice: [],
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

  it('führt von der KI über die Anmeldung bei Lexware bis in die Anwendung', async () => {
    const { fixture, http } = await start({ state: 'missing' }, { state: 'off' });
    expect(find('setup-sign-in')).toBeNull();
    get('provider-mistral').click();
    await fixture.whenStable();
    expect(get('setup-ai').textContent).toContain('in Frankreich');
    expect(find('assistant-model')).toBeNull();
    const field = get<HTMLInputElement>('assistant-key');
    field.value = 'erfundener-schluessel';
    field.dispatchEvent(new Event('input'));
    get('setup-ai-next').click();
    http.expectOne({ method: 'POST', url: '/api/assistant' }).flush(ON);
    await settle(fixture);

    expect(document.activeElement?.textContent).toContain('Melde dich bei Lexware an');
    // Wer es selbst machen wollte, findet zurück.
    get('setup-by-hand').click();
    await fixture.whenStable();
    expect(find('setup-sign-in')).toBeNull();
    get('setup-not-by-hand').click();
    await fixture.whenStable();
    expect(find('setup-form')).toBeNull();
    get('setup-sign-in').click();
    const signIn = http.expectOne('/api/setup');
    expect(signIn.request.body).toEqual({ signIn: true });
    signIn.flush({ state: 'missing', waiting: 'signIn' });
    await vi.waitFor(() => expect(get('setup-waiting').textContent).toContain('Melde dich jetzt'));
    const next = async (setup: Setup) =>
      (await vi.waitFor(() => http.expectOne({ method: 'GET', url: '/api/setup' }))).flush(setup);
    const terms = { text: 'Hiermit stimme ich zu.', url: 'https://agb.lexware.de/erfunden' };
    await next({ state: 'missing', waiting: 'agree', terms });
    await vi.waitFor(() => expect(get('setup-terms').textContent).toContain(terms.text));
    expect(get<HTMLAnchorElement>('setup-terms-link').href).toBe(terms.url);
    // Eine Nachfrage von vor dem Ja ist noch unterwegs. Ihre Antwort zählt danach nicht mehr.
    const old = await vi.waitFor(() => http.expectOne({ method: 'GET', url: '/api/setup' }));
    get('setup-agree').click();
    const agree = await vi.waitFor(() =>
      http.expectOne((r) => r.method === 'POST' && r.url === '/api/setup'),
    );
    expect(agree.request.body).toEqual({ agree: terms.url });
    agree.flush({ state: 'missing', waiting: 'create' });
    old.flush({ state: 'missing', waiting: 'agree', terms });
    await vi.waitFor(() => expect(get('setup-waiting').textContent).toContain('Fast geschafft'));
    await next({ state: 'ready' });
    await vi.waitFor(() => expect(find('stage')).not.toBeNull());
    await new Promise((resolve) => setTimeout(resolve, 30));
    http.expectNone('/api/setup');
  });

  it('fragt nach dem Geschäft, bevor es zu Lexware geht: Kacheln, eigene Worte oder beides', async () => {
    const { fixture, http } = await start({ state: 'missing' }, ON, { ...TOLD, trades: [] });
    get('setup-way-real').click();
    await settle(fixture);
    expect(find('setup-sign-in')).toBeNull();
    expect(find('setup-practice')).toBeNull();
    expect(get<HTMLButtonElement>('setup-business-next').disabled).toBe(true);
    get('trade-friseur').click();
    get('trade-laden').click();
    get('trade-laden').click();
    const text = get<HTMLTextAreaElement>('business-text');
    text.value = ' Ich vermiete zwei Stühle. ';
    text.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    get('setup-business-next').click();
    const told = { trades: ['friseur'], text: 'Ich vermiete zwei Stühle.' };
    const request = http.expectOne({ method: 'POST', url: '/api/business' });
    expect(request.request.body).toEqual(told);
    request.flush({ message: 'Das hat nicht geklappt.' }, { status: 500, statusText: '' });
    await settle(fixture);
    expect(get('business-error').textContent).toContain('nicht geklappt');
    get('setup-business-next').click();
    http
      .expectOne({ method: 'POST', url: '/api/business' })
      .flush({ ...told, choices: TOLD.choices });
    await settle(fixture);
    expect(find('setup-sign-in')).not.toBeNull();
    expect(document.activeElement?.textContent).toContain('Melde dich bei Lexware an');
  });

  it('ausprobieren: Geschäft, kostenlose KI, und ohne Lexware geht es los', async () => {
    const { fixture, http } = await start(
      { state: 'missing' },
      { state: 'off' },
      { ...TOLD, trades: [] },
    );
    get('setup-way-try').click();
    await settle(fixture);
    get('setup-back').click();
    await settle(fixture);
    get('setup-way-try').click();
    await settle(fixture);
    expect(document.querySelector('.setup-way')?.textContent).not.toContain('Lexware');
    get('trade-laden').click();
    await fixture.whenStable();
    get('setup-business-next').click();
    http.expectOne({ method: 'POST', url: '/api/business' }).flush(TOLD);
    await settle(fixture);
    const free = CHOICES.cloud.map((c) => ({ ...c, id: 'openrouter', name: 'OpenRouter' }));
    http
      .expectOne('/api/providers')
      .flush({ advice: 'Lieber Europa.', cloud: [...CHOICES.cloud, ...free], local: [] });
    await settle(fixture);
    expect(get<HTMLInputElement>('provider-openrouter').checked).toBe(true);
    // Der Rat gilt echten Daten, und hier ist alles erfunden.
    expect(find('assistant-advice')).toBeNull();
    // Eine andere KI darf es genauso sein.
    get('provider-mistral').click();
    await settle(fixture);
    const key = get<HTMLInputElement>('assistant-key');
    key.value = 'sk-1234567890';
    key.dispatchEvent(new Event('input'));
    get('setup-ai-next').click();
    http.expectOne({ method: 'POST', url: '/api/assistant' }).flush(ON);
    await settle(fixture);
    expect(find('setup-trying')).not.toBeNull();
    const practise = http.expectOne({ method: 'POST', url: '/api/setup' });
    expect(practise.request.body).toEqual({ practice: true });
    practise.flush({ message: 'Das hat nicht geklappt.' }, { status: 500, statusText: '' });
    await settle(fixture);
    expect(get('setup-error').textContent).toContain('nicht geklappt');
    expect(find('setup-practice')).not.toBeNull();
  });

  it('rät einer Praxis bei der Auswahl zu Europa oder dem eigenen Rechner', async () => {
    const { fixture, http } = await start(
      { state: 'missing' },
      { state: 'off' },
      { ...TOLD, trades: [] },
    );
    get('setup-way-real').click();
    await settle(fixture);
    get('trade-friseur').click();
    await fixture.whenStable();
    get('setup-business-next').click();
    http
      .expectOne({ method: 'POST', url: '/api/business' })
      .flush({ ...TOLD, trades: ['friseur'] });
    await settle(fixture);
    (await vi.waitFor(() => http.expectOne('/api/providers'))).flush({
      ...CHOICES,
      advice: 'Nimm am besten Europa.',
    });
    await settle(fixture);
    expect(get('assistant-advice').textContent).toContain('Europa');
  });

  it('ohne KI geht es weder in den Übungsbetrieb noch zu Lexware', async () => {
    await start({ state: 'missing' }, { state: 'off' });
    expect(find('setup-ai')).not.toBeNull();
    expect(find('setup-practice')).toBeNull();
    expect(find('setup-sign-in')).toBeNull();
  });

  it('bricht das Anmelden ab', async () => {
    const { fixture, http } = await start({ state: 'missing' });
    get('setup-sign-in').click();
    http.expectOne('/api/setup').flush({ state: 'missing', waiting: 'signIn' });
    (await vi.waitFor(() => get('setup-cancel'))).click();
    const cancel = http.expectOne({ method: 'POST', url: '/api/setup' });
    expect(cancel.request.body).toEqual({ signIn: false });
    cancel.flush({ state: 'missing' });
    await settle(fixture);
    expect(find('setup-waiting')).toBeNull();
    expect(find('setup-sign-in')).not.toBeNull();
  });

  it('ist nur der Schlüssel abgelaufen, geht es gleich bei Lexware weiter', async () => {
    await start({ state: 'missing', message: 'Nimmt ihn nicht mehr an.' }, { state: 'off' });
    expect(get('setup-error').textContent).toContain('nicht mehr an');
    expect(find('setup-sign-in')).not.toBeNull();
  });
});
