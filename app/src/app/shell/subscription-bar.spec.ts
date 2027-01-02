import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { Books } from '../data/books';
import { connect, find, get, settle } from '../testing';
import { Shell } from './shell';

describe('Testzeit und Abo', () => {
  it('führt zur Bezahlseite und fragt erst danach, ob bezahlt ist', async () => {
    const { http } = connect('work');
    const fixture = TestBed.createComponent(Shell);
    document.body.append(fixture.nativeElement);
    await fixture.whenStable();
    expect(find('subscription')).toBeNull();

    const { overview } = TestBed.inject(Books);
    const info = {
      text: 'Noch 7 Tage',
      over: false,
      month: 'https://abo.example.com/monat',
      year: 'https://abo.example.com/jahr',
    };
    overview.patch({ subscription: { ...info, ordered: false } });
    await settle(fixture);
    expect(get('subscription-text').textContent).toContain('Noch 7 Tage');
    expect(find('job-checkSubscription')).toBeNull();
    const link = get('subscription-month');
    expect(link.getAttribute('href')).toBe(info.month);
    expect(link.textContent).toContain('zzgl. USt.');
    expect(get('subscription-year').textContent).toContain('zzgl. USt.');
    expect(get('subscription-year').getAttribute('href')).toBe(info.year);
    link.addEventListener('click', (event) => event.preventDefault());
    link.click();
    http.expectOne({ method: 'POST', url: '/api/subscription' }).flush(null);

    overview.patch({ subscription: { ...info, ordered: true } });
    await settle(fixture);
    get('job-checkSubscription').click();
    expect(http.expectOne('/api/jobs').request.body).toEqual({ job: 'checkSubscription' });
  });
});
