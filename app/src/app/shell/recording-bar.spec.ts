import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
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
});
