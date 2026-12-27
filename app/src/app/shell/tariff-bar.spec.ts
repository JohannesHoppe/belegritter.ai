import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { Books } from '../data/books';
import { connect, find, get, settle } from '../testing';
import { Shell } from './shell';

describe('Lexware-Version', () => {
  it('warnt über jeder Seite, bis sie passt, und lässt sich noch einmal prüfen', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const { http } = connect('work');
    const fixture = TestBed.createComponent(Shell);
    document.body.append(fixture.nativeElement);
    await fixture.whenStable();
    expect(find('tariff')).toBeNull();

    const { overview } = TestBed.inject(Books);
    overview.patch({ tariff: 'Gebucht ist „M“.' });
    await settle(fixture);
    expect(get('tariff-text').textContent).toContain('„M“');
    expect(get('tariff-change').getAttribute('href')).toContain('/subscription/contracts/account');
    get('job-checkTariff').click();
    expect(http.expectOne('/api/jobs').request.body).toEqual({ job: 'checkTariff' });

    overview.patch({ tariff: undefined });
    await settle(fixture);
    expect(find('tariff')).toBeNull();
  });
});
