import { Component, computed, inject } from '@angular/core';
import { LexwareView } from '../data/lexware-view';
import { ShellState } from './shell-state';

/** Der Griff zwischen Belegritter und Lexware. Ziehen verschiebt die Grenze, ein Doppelklick teilt wieder gleichmäßig, und mit den Pfeiltasten geht es auch. */
@Component({
  selector: 'app-divider',
  template: '<span></span>',
  host: {
    role: 'separator',
    tabindex: '0',
    'aria-orientation': 'vertical',
    'aria-label': 'Breite von Lexware',
    'aria-valuemin': '0',
    'aria-valuemax': '100',
    '[attr.aria-valuenow]': 'percent()',
    title: 'Ziehen ändert die Breite, ein Doppelklick teilt wieder gleichmäßig',
    'data-testid': 'divider',
    '[style.right.px]': 'state.lexwareWidth()',
    '(pointerdown)': 'start($event)',
    '(pointermove)': 'move($event)',
    '(pointerup)': 'view.dragging.set(false)',
    '(pointercancel)': 'view.dragging.set(false)',
    '(dblclick)': 'state.halve()',
    '(keydown.arrowleft)': 'state.nudge(0.02)',
    '(keydown.arrowright)': 'state.nudge(-0.02)',
  },
  styles: `
    :host {
      position: absolute;
      z-index: 5;
      top: 0;
      bottom: 0;
      display: grid;
      place-items: center;
      width: 16px;
      margin-right: -8px;
      cursor: col-resize;
      touch-action: none;
      outline: none;
    }

    span {
      width: 6px;
      height: 64px;
      border-radius: var(--mat-sys-corner-full);
      background: var(--mat-sys-outline);
      transition:
        height 120ms,
        background 120ms;
    }

    :host(:hover) span,
    :host(:focus-visible) span,
    :host(:active) span {
      height: 96px;
      background: var(--mat-sys-primary);
    }
  `,
})
export class Divider {
  readonly state = inject(ShellState);
  readonly view = inject(LexwareView);
  readonly percent = computed(() => Math.round(this.state.share() * 100));

  start(event: PointerEvent): void {
    if (event.button !== 0) return;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    this.view.dragging.set(true);
  }

  move(event: PointerEvent): void {
    if (this.view.dragging()) this.state.drag(event.clientX);
  }
}
