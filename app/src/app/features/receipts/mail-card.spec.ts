import { TestBed } from '@angular/core/testing';
import type { MailSetup } from '@protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { connect, find, get, settle } from '../../testing';
import { MailCard } from './mail-card';

const clientId = '123-abc.apps.googleusercontent.com';

async function render(mail: MailSetup, stage: 'work' | 'practice' = 'work') {
  const { http, events } = connect(stage);
  events.send({ type: 'changed', what: ['mail'] });
  http.expectOne('/api/mail').flush(mail);
  const fixture = TestBed.createComponent(MailCard);
  document.body.append(fixture.nativeElement);
  await settle(fixture);
  return { http, fixture, settle: () => settle(fixture) };
}
function type(id: string, text: string) {
  get<HTMLInputElement>(id).value = text;
  get(id).dispatchEvent(new Event('input'));
}

describe('Dein Postfach', () => {
  afterEach(() => document.body.replaceChildren());

  it('verbindet mit dem eigenen Zugang und schickt den Nutzer dann zu Google', async () => {
    const { http, settle } = await render({ state: 'off' });
    get('mail-start').click();
    await settle();
    type('mail-client-id', 'irgendwas');
    get('mail-connect').click();
    await settle();
    http.expectNone('/api/mail');
    type('mail-client-id', ` ${clientId} `);
    type('mail-client-secret', 'wort');
    get('mail-connect').click();
    const post = http.expectOne({ method: 'POST', url: '/api/mail' });
    expect(post.request.body).toEqual({ clientId, clientSecret: 'wort' });
    const url = 'https://accounts.google.com/x';
    post.flush({ state: 'waiting', url });
    (await vi.waitFor(() => http.expectOne({ method: 'GET', url: '/api/mail' }))).flush({
      state: 'waiting',
      url,
    });
    await settle();
    expect(get<HTMLAnchorElement>('mail-google').href).toBe(url);
    expect(find('mail-client-secret')).toBeNull();
  });

  it('bietet verbunden die Suche an und sagt, was Google gemeldet hat', async () => {
    const { http, settle } = await render({ state: 'on' });
    expect(find('job-searchMail')).not.toBeNull();
    get('mail-disconnect').click();
    http.expectOne({ method: 'DELETE', url: '/api/mail' }).flush({ state: 'off' });
    (await vi.waitFor(() => http.expectOne({ method: 'GET', url: '/api/mail' }))).flush({
      state: 'off',
      message: 'Melde dich bitte neu an.',
    });
    await settle();
    expect(get('mail-message').textContent).toContain('neu an');
    expect(find('mail-start')).not.toBeNull();
  });

  it('gibt es im Übungsbetrieb nicht', async () => {
    await render({ state: 'off' }, 'practice');
    expect(find('mail')).toBeNull();
  });
});
