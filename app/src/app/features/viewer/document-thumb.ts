import { Component, ElementRef, computed, effect, inject, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { Thumbs } from './thumbs';

/** Das erste Blatt eines Belegs als kleines Bild. Es ist nur Bild; anklickbar macht es der Knopf darum. */
@Component({
  selector: 'app-document-thumb',
  imports: [MatIcon],
  host: { 'aria-hidden': 'true', '[class.large]': 'large()' },
  template: `
    @if (url(); as src) {
      <img alt="" data-testid="thumb-image" [src]="src" />
    } @else {
      <mat-icon svgIcon="receipt" [class.waiting]="thumb()().state === 'waiting'" />
    }
  `,
  styleUrl: './document-thumb.scss',
})
export class DocumentThumb {
  private readonly thumbs = inject(Thumbs);
  readonly id = input.required<string>();
  readonly large = input(false);
  readonly thumb = computed(() => this.thumbs.of(this.id()));
  readonly url = computed(() => {
    const thumb = this.thumb()();
    return thumb.state === 'ready' ? thumb.url : null;
  });

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    effect((onCleanup) => {
      const id = this.id();
      const seen = new IntersectionObserver((entries) => {
        if (entries.at(-1)?.isIntersecting) this.thumbs.want(id);
        else this.thumbs.drop(id);
      });
      seen.observe(element);
      onCleanup(() => {
        seen.disconnect();
        this.thumbs.drop(id);
      });
    });
  }
}
