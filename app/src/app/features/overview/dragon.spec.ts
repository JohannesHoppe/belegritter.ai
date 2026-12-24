import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { Dragon, dragonScale } from './dragon';

async function render(count: number, useImages: boolean): Promise<HTMLElement> {
  const fixture = TestBed.createComponent(Dragon);
  fixture.componentRef.setInput('count', count);
  fixture.componentRef.setInput('useImages', useImages);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('Zetteldrache', () => {
  it('ist bei 0 winzig, wächst mit jedem Zettel und ist ab 100 ausgewachsen', () => {
    expect(dragonScale(0)).toBe(0.2);
    for (let n = 0; n < 100; n++) expect(dragonScale(n + 1)).toBeGreaterThan(dragonScale(n));
    expect(dragonScale(100)).toBe(1);
    expect(dragonScale(5000)).toBe(1);
  });

  it('fragt ohne fertige Bilder keines an', async () => {
    const element = await render(100, false);
    expect(element.querySelector('img')).toBeNull();
    expect(element.querySelector('svg')).not.toBeNull();
  });

  it('nimmt mit Bildern den kleinen oder den großen Drachen', async () => {
    const image = async (n: number) => (await render(n, true)).querySelector('img')?.src;
    expect(await image(3)).toContain('drache-klein');
    expect(await image(80)).toContain('drache-gross');
  });
});
