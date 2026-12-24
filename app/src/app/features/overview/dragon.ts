import { Component, computed, input } from '@angular/core';
import { DRAGON_BIG, DRAGON_IMAGES_READY, DRAGON_SMALL } from './dragon-images';

/** Ab so vielen unerledigten Sachen ist der Drache ausgewachsen. */
const FULL_GROWN = 100;
const SMALLEST = 0.2;
/** Ab hier zeigt sich der große, fauchende Drache statt des kleinen. */
const TURNS_FIERCE = 20;
const MOST_SHEETS = 14;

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
      @if (useImages()) {
        <img [src]="image()" alt="" />
      } @else {
        <svg viewBox="0 0 200 200" aria-hidden="true" focusable="false">
          <ellipse class="ground" cx="100" cy="192" rx="80" ry="6" />
          @for (sheet of sheets(); track sheet.y) {
            <g [attr.transform]="sheet.transform">
              <rect class="sheet" x="40" [attr.y]="sheet.y" width="120" height="16" rx="2" />
              <path class="ink" [attr.d]="sheet.ink" />
            </g>
          }
        </svg>
      }
    </div>
  `,
  styleUrl: './dragon.scss',
})
export class Dragon {
  readonly count = input.required<number>();
  readonly useImages = input(DRAGON_IMAGES_READY);

  readonly scale = computed(() => dragonScale(this.count()));
  readonly image = computed(() => dragonImage(this.count()));
  /** Der Papierstapel bis zu den Bildern: je mehr offen ist, desto mehr Lagen. */
  readonly sheets = computed(() => {
    const amount = Math.max(2, Math.round(this.scale() * MOST_SHEETS));
    return Array.from({ length: amount }, (_, i) => {
      const y = 176 - i * 12;
      const tilt = ((i * 37) % 9) - 4;
      const shift = ((i * 53) % 15) - 7;
      return {
        y,
        transform: `translate(${shift} 0) rotate(${tilt} 100 ${y + 8})`,
        ink: `M52 ${y + 6}h${40 + ((i * 29) % 40)}M52 ${y + 10}h${24 + ((i * 17) % 30)}`,
      };
    });
  });
}
