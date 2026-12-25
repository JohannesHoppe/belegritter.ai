import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { UiSeen } from '@protocol';
import { describe, expect, it, vi } from 'vitest';
import { connect, find, get, settle } from '../testing';
import { Shell } from './shell';

async function render() {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const server = connect('work');
  const fixture = TestBed.createComponent(Shell);
  document.body.append(fixture.nativeElement);
  await fixture.whenStable();
  return { ...server, fixture };
}

describe('Mitschnitt', () => {
  it('ist im normalen Betrieb nicht zu sehen', async () => {
    await render();
    expect(find('recording')).toBeNull();
  });

  it('schickt eine Anmerkung mit der Seite; geht es schief, bleibt der Text stehen', async () => {
    const { http, events, fixture } = await render();
    events.activity({ recording: true });
    await settle(fixture);
    const field = get<HTMLInputElement>('remark-text');
    const type = (text: string) => {
      field.value = text;
      field.dispatchEvent(new Event('input'));
      return settle(fixture);
    };
    await type(' Der Lieferant ist falsch. ');
    get('remark-save').click();
    const request = http.expectOne('/api/remarks');
    expect(request.request.body).toEqual({ text: 'Der Lieferant ist falsch.', page: '/' });
    request.flush(null, { status: 500, statusText: '' });
    await settle(fixture);
    expect(field.value).toBe(' Der Lieferant ist falsch. ');

    get('remark-save').click();
    http.expectOne('/api/remarks').flush(null);
    await settle(fixture);
    expect(field.value).toBe('');
  });

  it('schickt mit, was zu sehen war, was der Nutzer tat und welche Fehler auftraten, aber keinen Schlüssel', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { http, events, fixture } = await render();
    const sent: UiSeen[] = [];
    // Einer nach dem anderen: Der nächste geht erst hinaus, wenn der vorige angekommen ist.
    const receive = () => {
      for (let open = http.match('/api/seen'); open.length > 0; open = http.match('/api/seen'))
        for (const request of open) {
          sent.push(request.request.body as UiSeen);
          request.flush(null);
        }
    };
    events.activity({ recording: true });
    await settle(fixture);
    await vi.waitFor(() => {
      receive();
      expect(sent[0]?.text).toContain('Mitschnitt für die Entwicklung');
    });
    get('recording').append(
      Object.assign(document.createElement('input'), { type: 'password', value: 'geheim' }),
    );
    document
      .querySelector('input[type=password]')
      ?.dispatchEvent(new Event('change', { bubbles: true }));
    get('remark-text').click();
    console.error(new Error('Bild fehlt'));
    receive();
    expect(sent.filter((s) => s.did === 'click').map((s) => s.name)).toEqual([
      'Anmerkung zum Mitschnitt',
    ]);
    expect(sent.find((s) => s.did === 'problem')?.text).toContain('Bild fehlt');
    expect(JSON.stringify(sent)).not.toContain('geheim');

    fixture.destroy();
    document.body.click();
    http.expectNone('/api/seen');
  });
});
