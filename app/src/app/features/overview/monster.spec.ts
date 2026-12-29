import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { Monster, monsterMood, monsterScale } from './monster';

async function render(count: number): Promise<HTMLElement> {
  const fixture = TestBed.createComponent(Monster);
  fixture.componentRef.setInput('count', count);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('Bürokratiemonster', () => {
  it('ist bei 0 klein, wächst mit jedem Zettel und ist ab 100 ausgewachsen', () => {
    expect(monsterScale(0)).toBe(0.45);
    for (let n = 0; n < 100; n++) expect(monsterScale(n + 1)).toBeGreaterThan(monsterScale(n));
    expect(monsterScale(100)).toBe(1);
    expect(monsterScale(5000)).toBe(1);
  });

  it('bekommt mit den offenen Sachen mehr Köpfe, und erledigt bleibt nur ein Papierknäuel', async () => {
    const image = async (n: number) => (await render(n)).querySelector('img')?.src;
    for (const [n, heads] of [
      [0, 0],
      [1, 1],
      [4, 1],
      [5, 2],
      [80, 4],
      [5000, 5],
    ] as const) {
      expect(await image(n)).toContain(`monster-${heads}-platzhalter`);
    }
    expect(monsterMood(0)).toContain('Papierknäuel');
    expect(monsterMood(1)).toContain('einen Kopf');
    expect(monsterMood(30)).toContain('drei Köpfe');
  });
});
