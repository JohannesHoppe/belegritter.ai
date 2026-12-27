import { TestBed } from '@angular/core/testing';
import type { Viewable } from '@protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { connect, find, get, settle } from '../../testing';
import { ShowButtons } from './show-buttons';

const lines = (count: number): Viewable[] =>
  Array.from({ length: count }, (_, i) => ({
    kind: 'transaction',
    id: `u${i}`,
    label: `Umsatz ${i}`,
  }));

describe('Knöpfe zum Ansehen', () => {
  afterEach(() => document.body.replaceChildren());

  async function render(items: Viewable[]) {
    connect('read');
    const fixture = TestBed.createComponent(ShowButtons);
    fixture.componentRef.setInput('items', items);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    return {
      count: () => document.querySelectorAll('[data-testid=show]').length,
      settle: () => settle(fixture),
    };
  }

  it('klappt lange Reihen ein und zeigt sie auf Wunsch ganz', async () => {
    const { count, settle: again } = await render(lines(10));
    expect(count()).toBe(3);
    expect(get('show-all').textContent).toContain('Weitere 7 ansehen');
    get('show-all').click();
    await again();
    expect(count()).toBe(10);
    expect(find('show-all')).toBeNull();
  });

  it('versteckt keinen einzelnen Beleg', async () => {
    const { count } = await render(lines(4));
    expect(count()).toBe(4);
    expect(find('show-all')).toBeNull();
  });
});
