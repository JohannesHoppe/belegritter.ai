import { TestBed } from '@angular/core/testing';
import type { AiChoices, AssistantSetup } from '@protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { connect, find, get, settle } from '../../testing';
import { AssistantCard } from './assistant-card';

const ON: AssistantSetup = {
  state: 'on',
  provider: 'anthropic',
  modelId: 'claude-sonnet-5-6',
  model: 'Claude Sonnet 5.6',
  company: 'Anthropic',
  spent: 134_000,
};

const CHOICES: AiChoices = {
  cloud: [
    {
      id: 'openai',
      name: 'OpenAI',
      place: 'in den USA',
      country: 'us',
      way: [
        { page: 'Guthaben aufladen', url: 'https://openai.example/guthaben', text: 'Lade auf.' },
        { page: 'Schlüssel erstellen', url: 'https://openai.example/neu', text: 'Kopiere ihn.' },
      ],
      data: 'Trainiert nicht.',
      contract: 'https://avv.example',
      models: [
        { id: 'gpt-1', name: 'GPT 1' },
        { id: 'gpt-2', name: 'GPT 2' },
      ],
    },
    {
      id: 'anthropic',
      name: 'Anthropic',
      place: 'in den USA',
      country: 'us',
      way: [
        { page: 'Guthaben aufladen', url: 'https://anthropic.example/guthaben', text: 'Lade auf.' },
        { page: 'Schlüssel erstellen', url: 'https://anthropic.example/neu', text: 'Kopiere ihn.' },
      ],
      data: 'Trainiert nicht.',
      contract: 'https://avv.example',
      models: [
        { id: 'claude-opus-5-6', name: 'Claude Opus 5.6' },
        { id: 'claude-sonnet-5-6', name: 'Claude Sonnet 5.6' },
      ],
    },
    {
      id: 'openrouter',
      name: 'OpenRouter',
      place: 'in den USA',
      country: 'us',
      signIn: true,
      note: 'kostenlos testen',
      way: [],
      data: 'Sammelt nichts.',
      contract: 'https://avv.example',
      models: [
        { id: 'gratis:free', name: 'Gratis', data: 'Trainiert vielleicht.' },
        { id: 'bezahlt', name: 'Bezahlt' },
      ],
    },
  ],
  local: [],
};
const type = (id: string, text: string) => {
  const field = get<HTMLInputElement>(id);
  field.value = text;
  field.dispatchEvent(new Event('input'));
};

async function render(setup: AssistantSetup) {
  const { http, events } = connect('work');
  events.send({ type: 'changed', what: ['assistant'] });
  http.expectOne('/api/assistant').flush(setup);
  const fixture = TestBed.createComponent(AssistantCard);
  document.body.append(fixture.nativeElement);
  await settle(fixture);
  return { http, settle: () => settle(fixture) };
}

describe('Dein Assistent', () => {
  afterEach(() => document.body.replaceChildren());

  it('Anbieter antippen, Schlüssel einfügen, einschalten: vorher steht da, wohin das Gespräch geht', async () => {
    const { http, settle } = await render({ state: 'off' });
    get('assistant-begin').click();
    await settle();
    http.expectOne('/api/providers').flush(CHOICES);
    await settle();
    expect(find('assistant-key')).toBeNull();
    expect(get<HTMLButtonElement>('assistant-connect').disabled).toBe(true);
    get('provider-openai').click();
    await settle();
    expect(get('assistant-where').textContent).toContain('an OpenAI in den USA');
    expect(get('assistant-where').textContent).toContain('dabei etwas entgehen');
    expect(get('assistant-contract').textContent).toMatch(/schließe dort einen\s+Vertrag zur/);
    const links = document.querySelectorAll<HTMLAnchorElement>('[data-testid="assistant-way"]');
    expect([...links].map((a) => a.href)).toEqual([
      'https://openai.example/guthaben',
      'https://openai.example/neu',
    ]);
    expect(get<HTMLInputElement>('assistant-key').type).toBe('password');
    get('assistant-connect').click();
    http.expectNone({ method: 'POST', url: '/api/assistant' });

    type('assistant-key', ' sk-1234567890 ');
    await settle();
    get('assistant-connect').click();
    const sent = http.expectOne({ method: 'POST', url: '/api/assistant' });
    expect(sent.request.body).toEqual({
      provider: 'openai',
      model: 'gpt-1',
      key: 'sk-1234567890',
      agreed: true,
    });
    sent.flush(
      { code: 'aiKey', message: 'OpenAI kennt diesen Schlüssel nicht.' },
      { status: 409, statusText: 'Conflict' },
    );
    await settle();
    expect(get('assistant-error').textContent).toContain('kennt diesen Schlüssel nicht');
  });

  it('wechselt das Modell beim selben Anbieter ohne neuen Schlüssel, auch auf eines, das nicht in der Liste steht', async () => {
    const { http, settle } = await render(ON);
    get('assistant-switch').click();
    await settle();
    http.expectOne('/api/providers').flush(CHOICES);
    await settle();
    expect(get<HTMLInputElement>('provider-anthropic').checked).toBe(true);
    expect(get('assistant-model').textContent).toContain('Claude Sonnet 5.6');
    expect(find('assistant-key')).toBeNull();
    get('assistant-model').querySelector<HTMLElement>('.mat-mdc-select-trigger')?.click();
    await settle();
    [...document.querySelectorAll<HTMLElement>('mat-option')].at(-1)?.click();
    await settle();
    type('assistant-other-model', 'claude-morgen');
    await settle();
    get('assistant-connect').click();
    expect(http.expectOne({ method: 'POST', url: '/api/assistant' }).request.body).toEqual({
      provider: 'anthropic',
      model: 'claude-morgen',
      agreed: true,
    });
  });

  it('nimmt beim selben Anbieter auch einen neuen Schlüssel an', async () => {
    const { http, settle } = await render(ON);
    get('assistant-switch').click();
    await settle();
    http.expectOne('/api/providers').flush(CHOICES);
    await settle();
    get('assistant-new-key').click();
    await settle();
    type('assistant-key', 'sk-neu-1234567890');
    await settle();
    get('assistant-connect').click();
    expect(http.expectOne({ method: 'POST', url: '/api/assistant' }).request.body).toEqual({
      provider: 'anthropic',
      model: 'claude-sonnet-5-6',
      key: 'sk-neu-1234567890',
      agreed: true,
    });
  });

  it('findet Modelle auf diesem Rechner auch beim zweiten Nachsehen und verlangt dafür keinen Schlüssel', async () => {
    const { http, settle } = await render({ state: 'off' });
    get('assistant-begin').click();
    await settle();
    http.expectOne('/api/providers').flush(CHOICES);
    await settle();
    get('provider-local').click();
    await settle();
    expect(get('assistant-no-local').textContent).toContain('einen Anbieter aus');
    get('assistant-again').click();
    http
      .expectOne('/api/providers')
      .flush({ ...CHOICES, local: [{ id: 'qwen3:8b', name: 'qwen3:8b' }] });
    await settle();
    expect(get('assistant-where').textContent).toContain('höchste Datensouveränität');
    expect(find('assistant-contract')).toBeNull();
    get('assistant-connect').click();
    expect(http.expectOne({ method: 'POST', url: '/api/assistant' }).request.body).toEqual({
      provider: 'local',
      model: 'qwen3:8b',
      agreed: true,
    });
  });

  it('meldet bei OpenRouter ohne Schlüssel an, sagt je Modell, was mit den Daten geschieht, und macht nach der Zustimmung weiter', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const { http, settle } = await render({ state: 'off' });
    get('assistant-begin').click();
    await settle();
    http.expectOne('/api/providers').flush(CHOICES);
    await settle();
    expect(get('provider-openrouter').closest('label')?.textContent).toContain('kostenlos testen');
    get('provider-openrouter').click();
    await settle();
    expect(find('assistant-key')).toBeNull();
    expect(get('assistant-data').textContent).toContain('Trainiert vielleicht');
    get('assistant-model').querySelector<HTMLElement>('.mat-mdc-select-trigger')?.click();
    await settle();
    document.querySelectorAll<HTMLElement>('mat-option')[1]?.click();
    await settle();
    expect(get('assistant-data').textContent).toContain('Sammelt nichts');
    // Ein selbst eingetragenes Modell: Kostenlose dürfen die Daten sammeln, bezahlte nicht.
    get('assistant-model').querySelector<HTMLElement>('.mat-mdc-select-trigger')?.click();
    await settle();
    document.querySelectorAll<HTMLElement>('mat-option')[2]?.click();
    await settle();
    type('assistant-other-model', 'anderes:free');
    await settle();
    expect(get('assistant-data').textContent).toContain('Trainiert vielleicht');
    type('assistant-other-model', 'anderes');
    await settle();
    expect(get('assistant-data').textContent).toContain('Sammelt nichts');
    get('assistant-model').querySelector<HTMLElement>('.mat-mdc-select-trigger')?.click();
    await settle();
    document.querySelectorAll<HTMLElement>('mat-option')[1]?.click();
    await settle();
    get('assistant-connect').click();
    const sent = http.expectOne({ method: 'POST', url: '/api/assistant' });
    expect(sent.request.body).toEqual({ provider: 'openrouter', model: 'bezahlt', agreed: true });
    sent.flush({ state: 'off', waiting: 'https://openrouter.example/auth' });
    await settle();
    expect(open).toHaveBeenCalledWith(
      'https://openrouter.example/auth',
      '_blank',
      'noopener,noreferrer',
    );
    expect(get<HTMLAnchorElement>('assistant-sign-in-page').href).toBe(
      'https://openrouter.example/auth',
    );
    expect(get<HTMLButtonElement>('assistant-connect').disabled).toBe(true);
    http.expectOne('/api/signin').flush(ON);
    await settle();
    await vi.waitFor(() => expect(find('assistant-form')).toBeNull());
    open.mockRestore();
  });

  it('zeigt beim eigenen Abo den Weg zum Verbrauch statt eines Betrags', async () => {
    await render({
      ...ON,
      provider: 'chatgpt',
      company: 'ChatGPT',
      spent: 0,
      usage: 'https://chatgpt.example/usage',
    });
    expect(get('assistant-state').textContent).toContain('nutzt dein Abo bei ChatGPT');
    expect(get('assistant-state').textContent).not.toContain('gekostet');
    expect(get<HTMLAnchorElement>('assistant-usage').href).toBe('https://chatgpt.example/usage');
  });

  it('schweigt von Kosten, solange heute keine entstanden sind', async () => {
    await render({ ...ON, spent: 0 });
    expect(get('assistant-state').textContent).toContain('denkt im Gespräch mit.');
    expect(get('assistant-state').textContent).not.toContain('gekostet');
  });

  it('nennt die Kosten von heute und zeigt auf Wunsch, was hinausging', async () => {
    const { http, settle } = await render(ON);
    expect(get('assistant-state').textContent).toContain('0,13');
    get('assistant-sent').click();
    await settle();
    http.expectOne('/api/requests').flush([
      {
        id: 7,
        at: '2026-03-12T18:00:00Z',
        host: 'h',
        model: 'm',
        purpose: 'Gespräch',
        cost: 9,
        gist: 'Was liegt an?',
      },
    ]);
    await settle();
    expect(get('sent-gist').textContent).toBe('Was liegt an?');
    get('sent-row').click();
    http.expectOne('/api/requests/7').flush({ text: 'Du und Belegritter: Was liegt an?' });
    await settle();
    expect(get('sent-text').textContent).toContain('Was liegt an?');
    get('sent-older').click();
    http.expectOne('/api/requests?before=7').flush([]);
    await settle();
    expect(find('sent-older')).toBeNull();
  });

  it('füllt den Startprompt vor, setzt ihn zurück und speichert ihn, auch vor dem Einrichten', async () => {
    const { http, settle } = await render({ state: 'off' });
    get('assistant-prompt').click();
    await settle();
    http.expectOne('/api/prompt').flush({ text: 'Mein eigener.', usual: 'Der mitgelieferte.' });
    await settle();
    expect(get<HTMLTextAreaElement>('prompt-text').value).toBe('Mein eigener.');
    get('prompt-reset').click();
    await settle();
    expect(get<HTMLTextAreaElement>('prompt-text').value).toBe('Der mitgelieferte.');
    expect(get<HTMLButtonElement>('prompt-reset').disabled).toBe(true);
    type('prompt-text', 'Sprich wie ein Ritter.');
    await settle();
    get('prompt-save').click();
    const sent = http.expectOne({ method: 'POST', url: '/api/prompt' });
    expect(sent.request.body).toEqual({ text: 'Sprich wie ein Ritter.' });
    sent.flush({ message: 'Ging nicht.' }, { status: 500, statusText: 'x' });
    await settle();
    expect(get('prompt-error').textContent).toContain('Ging nicht.');
    expect(get<HTMLTextAreaElement>('prompt-text').value).toBe('Sprich wie ein Ritter.');
  });

  it('trennt erst nach einer Rückfrage', async () => {
    const { http, settle } = await render(ON);
    get('assistant-disconnect').click();
    await settle();
    http.expectNone({ method: 'DELETE', url: '/api/assistant' });
    (
      await vi.waitFor(() => {
        const yes = [
          ...document.querySelectorAll<HTMLButtonElement>('mat-dialog-container button'),
        ].find((b) => b.textContent?.includes('Assistenten trennen'));
        if (!yes) throw new Error('noch keine Rückfrage');
        return yes;
      })
    ).click();
    (await vi.waitFor(() => http.expectOne({ method: 'DELETE', url: '/api/assistant' }))).flush({
      state: 'off',
    });
  });

  it('lässt einen Schlüssel aus der Umgebung in Ruhe', async () => {
    await render({ ...ON, fixed: true });
    expect(find('assistant-disconnect')).toBeNull();
  });

  it('die Angaben zum Geschäft lassen sich später ändern', async () => {
    const { http, settle } = await render(ON);
    get('assistant-business').click();
    await settle();
    const choices = [{ id: 'kurse', name: 'Kurse' }];
    http.expectOne('/api/business').flush({ trades: ['kurse'], text: 'Yoga', choices });
    await settle();
    expect(get<HTMLInputElement>('trade-kurse').checked).toBe(true);
    expect(get<HTMLTextAreaElement>('business-text').value).toBe('Yoga');
    get('trade-kurse').click();
    await settle();
    get('business-save').click();
    const request = http.expectOne({ method: 'POST', url: '/api/business' });
    expect(request.request.body).toEqual({ trades: [], text: 'Yoga' });
    request.flush({ trades: [], text: 'Yoga', choices });
    await vi.waitFor(() => expect(find('business-form')).toBeNull());
  });
});
