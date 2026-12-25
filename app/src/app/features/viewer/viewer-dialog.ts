import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import type { DocumentView, Viewable } from '@protocol';
import { firstValueFrom } from 'rxjs';
import { Api, blobMessage } from '../../data/api';
import { Books } from '../../data/books';
import { day, euro } from '../../shared/format';
import { Shares } from '../shared/shares';
import { PdfPages } from './pdf-pages';
import { ShowButtons } from './show-buttons';

const ZOOMS = [1, 1.5, 2, 3];

interface ShownFile {
  url: string;
  blob: Blob;
  pdf: boolean;
  name: string;
}

/** Ein Beleg oder ein Umsatz über den ganzen Bildschirm: links das Blatt, rechts die Angaben. Ändert nichts. */
@Component({
  selector: 'app-viewer-dialog',
  imports: [
    MatButtonModule,
    MatDialogModule,
    MatIconModule,
    MatProgressBarModule,
    PdfPages,
    Shares,
    ShowButtons,
  ],
  templateUrl: './viewer-dialog.html',
  styleUrl: './viewer-dialog.scss',
})
export class ViewerDialog {
  private readonly api = inject(Api);
  private readonly books = inject(Books);
  readonly what = inject<Viewable>(MAT_DIALOG_DATA);

  readonly euro = euro;
  readonly day = day;
  readonly view = signal<DocumentView | null>(null);
  readonly file = signal<ShownFile | null>(null);
  readonly index = signal(0);
  readonly problem = signal('');
  readonly files = computed(() => Array.from({ length: this.view()?.files ?? 0 }, (_, n) => n));
  readonly zoom = signal(1);
  readonly canZoomIn = computed(() => this.zoom() < (ZOOMS.at(-1) ?? 1));
  readonly canZoomOut = computed(() => this.zoom() > 1);

  readonly transaction = computed(() =>
    this.what.kind === 'transaction'
      ? this.books.transactions.value()?.find((t) => t.id === this.what.id)
      : undefined,
  );
  readonly title = computed(
    () => this.view()?.title ?? this.transaction()?.name ?? this.what.label,
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => this.forget());
    if (this.what.kind === 'document') void this.load();
  }

  private async load(): Promise<void> {
    try {
      const view = await firstValueFrom(this.api.document(this.what.id));
      this.view.set(view);
      if (view.files > 0) await this.open(0);
    } catch (error) {
      this.problem.set(await blobMessage(error));
    }
  }

  async open(index: number): Promise<void> {
    this.index.set(index);
    this.forget();
    this.problem.set('');
    try {
      const blob = await firstValueFrom(this.api.documentFile(this.what.id, index));
      if (this.index() !== index) return;
      const pdf = blob.type === 'application/pdf';
      const ending = pdf ? 'pdf' : blob.type === 'image/png' ? 'png' : 'jpg';
      const number = this.view()?.number ?? 'ohne Nummer';
      const name = `${this.title()} ${number}`.replace(/[\\/:*?"<>|]+/g, '-');
      this.file.set({ url: URL.createObjectURL(blob), blob, pdf, name: `${name}.${ending}` });
    } catch (error) {
      if (this.index() === index) this.problem.set(await blobMessage(error));
    }
  }

  private forget(): void {
    const file = this.file();
    if (file) URL.revokeObjectURL(file.url);
    this.file.set(null);
  }

  zoomBy(step: 1 | -1): void {
    const next = ZOOMS[ZOOMS.indexOf(this.zoom()) + step];
    if (next) this.zoom.set(next);
  }
}
