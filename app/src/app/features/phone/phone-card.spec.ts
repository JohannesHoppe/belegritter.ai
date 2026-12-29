import { TestBed } from '@angular/core/testing';
import type { PhoneSetup } from '@protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { connect, find, get, settle } from '../../testing';
import { PhoneCard } from './phone-card';

const OFF: PhoneSetup = { state: 'off', online: false, phones: [] };
const ON: PhoneSetup = {
  state: 'on',
  online: true,
  phones: [{ id: 'a-1', name: 'Pixel 10', since: '2026-12-29', connected: true }],
};

async function show(setup: PhoneSetup) {
  const { http, events } = connect('work');
  const fixture = TestBed.createComponent(PhoneCard);
  document.body.append(fixture.nativeElement as HTMLElement);
  const now = async (next: PhoneSetup) => {
    events.send({ type: 'changed', what: ['phones'] });
    http.expectOne('/api/phones').flush(next);
    await settle(fixture);
  };
  await now(setup);
  return { http, fixture, now };
}

describe('Dein Handy', () => {
  afterEach(() => document.body.replaceChildren());

  it('zeigt nichts, solange es keinen Vermittler gibt', async () => {
    await show({ state: 'unavailable' });
    expect(find('phones')).toBeNull();
  });

  it('zeigt den QR-Code, bis das Handy gekoppelt ist', async () => {
    const { http, fixture, now } = await show(OFF);
    get('phone-pair').click();
    http
      .expectOne({ method: 'POST', url: '/api/phones' })
      .flush({ ...OFF, code: { url: 'https://handy.example/#x', rows: ['101', '010', '111'] } });
    await settle(fixture);
    http.expectOne('/api/phones').flush(OFF);
    await settle(fixture);
    expect(get('phone-code').querySelector('path')?.getAttribute('d')).toBe(
      'M4 4h1v1h-1zM6 4h1v1h-1zM5 5h1v1h-1zM4 6h3v1h-3z',
    );
    await now(ON);
    expect(find('phone-code')).toBeNull();
    expect(get('phone').textContent).toContain('Pixel 10');
  });
});
