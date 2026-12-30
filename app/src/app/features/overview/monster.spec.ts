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
    expect(monsterScale(0)).toBe(0.65);
    for (let n = 0; n < 100; n++) expect(monsterScale(n + 1)).toBeGreaterThan(monsterScale(n));
    expect(monsterScale(100)).toBe(1);
    expect(monsterScale(5000)).toBe(1);
  });

  it('bekommt mit den offenen Sachen mehr Köpfe, und ist weg, wenn alles erledigt ist', async () => {
    const image = async (n: number) => (await render(n)).querySelector('img')?.src;
    for (const [n, heads] of [
      [0, 0],
      [1, 1],
      [4, 1],
      [5, 2],
      [80, 4],
      [5000, 5],
    ] as const) {
      expect(await image(n)).toContain(`monster-${heads}.webp`);
    }
  });

  it('sagt dazu einen Satz und zählt keine Köpfe', () => {
    expect(monsterMood(0)).toBe('Das Bürokratiemonster ist weg.');
    for (const n of [1, 30, 5000]) {
      expect(monsterMood(n)).toBe('Mit jedem erledigten Beleg wird das Bürokratiemonster kleiner.');
    }
  });
});
