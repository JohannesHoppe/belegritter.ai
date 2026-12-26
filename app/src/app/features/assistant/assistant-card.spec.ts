import { TestBed } from '@angular/core/testing';
import type { AssistantSetup } from '@protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { connect, find, get, settle } from '../../testing';
import { AssistantCard } from './assistant-card';

const ON: AssistantSetup = {
  state: 'on',
  model: 'claude-sonnet-5-6',
  spent: 134_000,
  dollarsPerDay: 2,
};

async function render(setup: AssistantSetup, stage: 'work' | 'practice' = 'work') {
  const { http, events } = connect(stage);
  events.send({ type: 'changed', what: ['assistant'] });
  http.expectOne('/api/assistant').flush(setup);
  const fixture = TestBed.createComponent(AssistantCard);
  document.body.append(fixture.nativeElement);
  await settle(fixture);
  return { http, settle: () => settle(fixture) };
}

describe('Dein Assistent', () => {
  afterEach(() => document.body.replaceChildren());

  it('schickt den Schlüssel erst, wenn der Nutzer zugestimmt hat', async () => {
    const { http, settle } = await render({ state: 'off' });
    get('assistant-begin').click();
    await settle();
    const key = get<HTMLInputElement>('assistant-key');
    expect(key.type).toBe('password');
    key.value = ' sk-ant-1234567 ';
    key.dispatchEvent(new Event('input'));
    get('assistant-connect').click();
    await settle();
    http.expectNone({ method: 'POST', url: '/api/assistant' });
    expect(get('assistant-error').textContent).toContain('Häkchen');

    get('assistant-agree').querySelector('input')?.click();
    get('assistant-connect').click();
    const sent = http.expectOne({ method: 'POST', url: '/api/assistant' });
    expect(sent.request.body).toEqual({ key: 'sk-ant-1234567', agreed: true });
    sent.flush(
      { code: 'aiKey', message: 'Anthropic kennt diesen Schlüssel nicht.' },
      { status: 409, statusText: 'Conflict' },
    );
    await settle();
    expect(get('assistant-error').textContent).toContain('kennt diesen Schlüssel nicht');
  });

  it('nennt die Kosten von heute und zeigt auf Wunsch, was hinausging', async () => {
    const { http, settle } = await render(ON);
    expect(get('assistant-state').textContent).toContain('0,13');
    get('assistant-sent').click();
    await settle();
    http
      .expectOne('/api/requests')
      .flush([
        { id: 7, at: '2026-03-12T18:00:00Z', host: 'h', model: 'm', purpose: 'Gespräch', cost: 9 },
      ]);
    await settle();
    get('sent-row').click();
    http.expectOne('/api/requests/7').flush({ text: 'Du und Belegritter: Was liegt an?' });
    await settle();
    expect(get('sent-text').textContent).toContain('Was liegt an?');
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

  it('lässt einen Schlüssel aus der Umgebung in Ruhe und fehlt im Übungsbetrieb', async () => {
    await render({ ...ON, fixed: true });
    expect(find('assistant-disconnect')).toBeNull();
    TestBed.resetTestingModule();
    document.body.replaceChildren();
    await render(ON, 'practice');
    expect(find('assistant')).toBeNull();
  });
});
