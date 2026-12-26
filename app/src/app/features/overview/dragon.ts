import { Component, computed, input } from '@angular/core';
import { DRAGON_BIG, DRAGON_SMALL } from './dragon-images';

/** Ab so vielen unerledigten Sachen ist der Drache ausgewachsen. */
const FULL_GROWN = 100;
const SMALLEST = 0.2;
/** Ab hier zeigt sich der große, fauchende Drache statt des kleinen. */
const TURNS_FIERCE = 20;

/** Größe zwischen `SMALLEST` und 1. Die Wurzel lässt schon wenige Zettel sichtbar wachsen. */
export function dragonScale(count: number): number {
  const grown = Math.sqrt(Math.min(Math.max(count, 0), FULL_GROWN) / FULL_GROWN);
  return SMALLEST + (1 - SMALLEST) * grown;
}

export function dragonImage(count: number): string {
  return count >= TURNS_FIERCE ? DRAGON_BIG : DRAGON_SMALL;
}

/** Was über den Drachen zu sagen ist; der Satz trägt für alle, die das Bild nicht sehen. */
export function dragonMood(count: number): string {
  if (count <= 0) return 'Der Zetteldrache ist winzig und zahm.';
  if (count < TURNS_FIERCE) return 'Der Zetteldrache ist noch klein.';
  if (count < FULL_GROWN) return 'Der Zetteldrache ist ganz schön gewachsen.';
  return 'Der Zetteldrache ist riesig.';
}

/** Der Zetteldrache: Größe und Bild folgen aus der Zahl der unerledigten Sachen. */
@Component({
  selector: 'app-dragon',
  template: `
    <div class="dragon" data-testid="dragon" [style.transform]="'scale(' + scale() + ')'">
      <img [src]="image()" alt="" />
    </div>
  `,
  styleUrl: './dragon.scss',
})
export class Dragon {
  readonly count = input.required<number>();

  readonly scale = computed(() => dragonScale(this.count()));
  readonly image = computed(() => dragonImage(this.count()));
}
