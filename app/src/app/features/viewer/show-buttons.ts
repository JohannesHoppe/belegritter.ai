import { Component, computed, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import type { Viewable } from '@protocol';
import { DocumentThumb } from './document-thumb';
import { Viewer } from './viewer';

const FEW = 3;

/** Je Beleg oder Umsatz ein Knopf, der ihn im Großen zeigt, bei Belegen mit kleinem Bild. */
@Component({
  selector: 'app-show-buttons',
  imports: [DocumentThumb, MatButtonModule, MatIconModule],
  template: `
    <div class="list">
      @for (item of visible(); track item.id) {
        <button
          type="button"
          matButton="outlined"
          data-testid="show"
          [class.picture]="item.kind === 'document'"
          [attr.aria-label]="'Ansehen: ' + item.label"
          (click)="viewer.open(item)"
        >
          @if (item.kind === 'transaction') {
            <mat-icon svgIcon="visibility" aria-hidden="true" />
          }
          <span class="label">
            @if (item.kind === 'document') {
              <app-document-thumb [id]="item.id" />
            }
            {{ item.label }}
          </span>
        </button>
      }
      @if (visible().length < items().length) {
        <button type="button" matButton data-testid="show-all" (click)="all.set(true)">
          Weitere {{ items().length - visible().length }} ansehen
        </button>
      }
    </div>
  `,
  styles: `
    .list {
      display: grid;
      gap: 8px;
      justify-items: start;
      margin: 8px 0;
    }

    button {
      max-width: 100%;
      height: auto;
      min-height: 40px;
      padding-block: 8px;
      text-align: start;
    }

    .picture {
      padding: 8px 16px 8px 8px;
      border-radius: var(--mat-sys-corner-medium);
    }

    .label {
      display: flex;
      gap: 12px;
      align-items: center;
    }
  `,
})
export class ShowButtons {
  readonly viewer = inject(Viewer);
  readonly items = input.required<readonly Viewable[]>();
  readonly all = signal(false);
  /** Lange Reihen rückten Frage und Knöpfe weit auseinander. Ein einzelner verborgener Beleg spart nichts. */
  readonly visible = computed(() =>
    this.all() || this.items().length <= FEW + 1 ? this.items() : this.items().slice(0, FEW),
  );
}
