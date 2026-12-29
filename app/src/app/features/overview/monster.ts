import { Component, computed, input } from '@angular/core';

/** Ab so vielen unerledigten Sachen ist das Monster ausgewachsen. */
const FULL_GROWN = 100;
const SMALLEST = 0.45;
/** Ab diesen Zahlen wächst ihm je ein weiterer Kopf. */
const NEXT_HEAD = [1, 5, 20, 50, FULL_GROWN];
const IN_WORDS = ['keinen', 'einen', 'zwei', 'drei', 'vier'];

/** Größe zwischen `SMALLEST` und 1. Die Wurzel lässt schon wenige Zettel sichtbar wachsen. */
export function monsterScale(count: number): number {
  const grown = Math.sqrt(Math.min(Math.max(count, 0), FULL_GROWN) / FULL_GROWN);
  return SMALLEST + (1 - SMALLEST) * grown;
}

/** Jeder Kopf steht für offene Sachen. Ist alles erledigt, bleibt nur ein Papierknäuel. */
export function monsterHeads(count: number): number {
  return NEXT_HEAD.filter((from) => count >= from).length;
}

/** Was über das Monster zu sagen ist; der Satz trägt für alle, die das Bild nicht sehen. */
export function monsterMood(count: number): string {
  const heads = monsterHeads(count);
  if (heads === 0) return 'Vom Bürokratiemonster ist nur ein Papierknäuel übrig.';
  if (heads === 1) return 'Das Bürokratiemonster hat nur noch einen Kopf.';
  if (heads < NEXT_HEAD.length) return `Das Bürokratiemonster hat ${IN_WORDS[heads]} Köpfe.`;
  return 'Das Bürokratiemonster faucht mit allen Köpfen.';
}

/** Das Bürokratiemonster: Größe und Köpfe folgen aus der Zahl der unerledigten Sachen. */
@Component({
  selector: 'app-monster',
  template: `
    <div class="monster" data-testid="monster" [style.transform]="'scale(' + scale() + ')'">
      <img [src]="image()" alt="" />
    </div>
  `,
  styleUrl: './monster.scss',
})
export class Monster {
  readonly count = input.required<number>();

  readonly scale = computed(() => monsterScale(this.count()));
  /** Platzhalter, bis die Zeichnungen fertig sind. Wie sie entstehen: `landing/design-system/prompts.html`. */
  readonly image = computed(() => `figuren/monster-${monsterHeads(this.count())}-platzhalter.svg`);
}
