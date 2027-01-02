import { Component, DestroyRef, computed, inject, signal, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import type { DocumentView, Viewable } from '@protocol';
import { firstValueFrom } from 'rxjs';
import { Api, blobMessage } from '../../data/api';
import { Books } from '../../data/books';
import { fitsTo } from '../../shared/fits-to';
import { day, euro } from '../../shared/format';
import { LoadError } from '../shared/load-error';
import { SalesPreviewView } from '../shared/sales-preview';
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
    LoadError,
    MatButtonModule,
    MatDialogModule,
    MatIconModule,
    MatProgressBarModule,
    SalesPreviewView,
    PdfPages,
    Shares,
    ShowButtons,
  ],
  host: { '(document:keydown)': 'onKey($event)' },
  templateUrl: './viewer-dialog.html',
  styleUrl: './viewer-dialog.scss',
})
export class ViewerDialog {
  private readonly api = inject(Api);
  readonly books = inject(Books);
  readonly what = inject<Viewable>(MAT_DIALOG_DATA);

  readonly euro = euro;
  readonly day = day;
  readonly fitsTo = fitsTo;
  readonly view = signal<DocumentView | null>(null);
  readonly file = signal<ShownFile | null>(null);
  readonly index = signal(0);
  readonly problem = signal('');
  readonly files = computed(() => Array.from({ length: this.view()?.files ?? 0 }, (_, n) => n));
  readonly zoom = signal(1);

  private readonly pdf = viewChild(PdfPages);
  readonly fromEnd = signal(false);
  private readonly sheet = computed(() => this.pdf()?.current() ?? 0);
  /** Ein Foto ist ein einziges Blatt. */
  private readonly sheets = computed(() => (this.pdf() ? (this.pdf()?.count() ?? 0) : 1));
  readonly canTurnBack = computed(() => this.sheet() > 0 || this.index() > 0);
  readonly canTurnOn = computed(
    () => this.sheet() < this.sheets() - 1 || this.index() < this.files().length - 1,
  );
  /** Leer, wenn es nichts zu blättern gibt. */
  readonly place = computed(() => {
    const files = this.files().length;
    const sheets = this.sheets();
    const sheet = sheets > 1 ? `Blatt ${this.sheet() + 1} von ${sheets}` : '';
    const file = files > 1 ? `Datei ${this.index() + 1} von ${files}` : '';
    return [file, sheet].filter(Boolean).join(', ');
  });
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

  /** Was danach noch ankommt, will niemand mehr sehen. */
  private closed = false;

  constructor() {
    if (this.what.kind === 'transaction') this.books.needs('transactions');
    inject(DestroyRef).onDestroy(() => {
      this.closed = true;
      this.forget();
    });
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

  async open(index: number, fromEnd = false): Promise<void> {
    this.index.set(index);
    this.fromEnd.set(fromEnd);
    this.forget();
    this.problem.set('');
    try {
      const blob = await firstValueFrom(this.api.documentFile(this.what.id, index));
      if (this.closed || this.index() !== index) return;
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

  /** Ein Blatt weiter oder zurück, am Ende einer Datei in die nächste. */
  turn(step: 1 | -1): void {
    if (!(step === 1 ? this.canTurnOn() : this.canTurnBack())) return;
    const sheet = this.sheet() + step;
    if (sheet >= 0 && sheet < this.sheets()) this.pdf()?.show(sheet);
    else void this.open(this.index() + step, step === -1);
  }

  onKey(event: KeyboardEvent): void {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || !this.place()) return;
    event.preventDefault();
    this.turn(event.key === 'ArrowRight' ? 1 : -1);
  }

  zoomBy(step: 1 | -1): void {
    const next = ZOOMS[ZOOMS.indexOf(this.zoom()) + step];
    if (next) this.zoom.set(next);
  }
}
