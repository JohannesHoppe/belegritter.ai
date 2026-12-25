import { TestBed } from '@angular/core/testing';
import type { MailSetup } from '@protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { connect, find, get, settle } from '../../testing';
import { MailCard } from './mail-card';

async function render(mail: MailSetup, stage: 'work' | 'practice' = 'work') {
  const { http, events } = connect(stage);
  events.send({ type: 'changed', what: ['mail'] });
  http.expectOne('/api/mail').flush(mail);
  const fixture = TestBed.createComponent(MailCard);
  document.body.append(fixture.nativeElement);
  await settle(fixture);
  return { http, fixture, settle: () => settle(fixture) };
}
describe('Dein Postfach', () => {
  afterEach(() => document.body.replaceChildren());

  it('öffnet mit einem Klick die Anmeldung bei Google, ohne nach etwas zu fragen', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const { http, settle } = await render({ state: 'off' });
    expect(document.querySelector('[data-testid=mail] input')).toBeNull();
    get('mail-start').click();
    const url = 'https://accounts.google.com/x';
    http.expectOne({ method: 'POST', url: '/api/mail' }).flush({ state: 'waiting', url });
    (await vi.waitFor(() => http.expectOne({ method: 'GET', url: '/api/mail' }))).flush({
      state: 'waiting',
      url,
    });
    await settle();
    expect(open).toHaveBeenCalledExactlyOnceWith(url, '_blank', 'noopener,noreferrer');
    expect(get<HTMLAnchorElement>('mail-google').href).toBe(url);
    open.mockRestore();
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

  it('gibt es im Übungsbetrieb nicht und nicht ohne Zugang bei Google', async () => {
    await render({ state: 'off' }, 'practice');
    expect(find('mail')).toBeNull();
    TestBed.resetTestingModule();
    await render({ state: 'unavailable' });
    expect(find('mail')).toBeNull();
  });
});
