import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { Books } from '../data/books';
import { connect, find, get, settle } from '../testing';
import { Shell } from './shell';

describe('Neue Version', () => {
  it('steht als Knopf unter der Navigation, ein Sicherheitsupdate als Band', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    connect('work');
    const fixture = TestBed.createComponent(Shell);
    document.body.append(fixture.nativeElement);
    await fixture.whenStable();
    expect(find('new-version')).toBeNull();

    const { overview } = TestBed.inject(Books);
    overview.patch({ newVersion: { version: '0.2.0', urgent: false } });
    await settle(fixture);
    expect(get('new-version').closest('mat-sidenav')).not.toBeNull();
    expect(get('new-version').getAttribute('role')).toBeNull();
    expect(get('new-version-link').title).toBe('Neue Version laden: 0.2.0');
    expect(get('new-version-link').getAttribute('href')).toBe(
      'https://belegritter.ai/download.html',
    );

    overview.patch({ newVersion: { version: '0.2.1', urgent: true } });
    await settle(fixture);
    expect(get('new-version').closest('mat-sidenav')).toBeNull();
    expect(get('new-version').getAttribute('role')).toBe('alert');
    expect(get('new-version').textContent).toContain('Sicherheitsupdate');
  });
});
