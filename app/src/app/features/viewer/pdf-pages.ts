import {
  Component,
  DestroyRef,
  ElementRef,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import type { PDFDocumentLoadingTask } from 'pdfjs-dist';

/** Mehr Bildpunkte je Seite bringen am Bildschirm nichts und kosten viel Speicher. */
const MAX_PIXELS = 12_000_000;

/** Alle Seiten eines PDFs untereinander, so breit wie der Platz mal `zoom`. Gezeichnet wird in dieser Oberfläche, Programme und Links im PDF bleiben wirkungslos. */
@Component({
  selector: 'app-pdf-pages',
  imports: [MatProgressBarModule],
  template: `
    @if (state() === 'loading') {
      <mat-progress-bar mode="indeterminate" aria-label="Der Beleg wird geladen" />
    } @else if (state() === 'failed') {
      <p role="alert" data-testid="viewer-failed">
        Diese Datei kann ich nicht anzeigen. Lade sie herunter und öffne sie mit einem anderen
        Programm.
      </p>
    }
    <div #pages class="pages" data-testid="pdf-pages"></div>
  `,
  styleUrl: './pages.scss',
})
export class PdfPages {
  readonly file = input.required<Blob>();
  readonly label = input.required<string>();
  readonly zoom = input(1);

  private readonly pages = viewChild.required<ElementRef<HTMLElement>>('pages');
  readonly state = signal<'loading' | 'ready' | 'failed'>('loading');
  private task: PDFDocumentLoadingTask | undefined;
  private turn = 0;

  constructor() {
    effect(() => {
      const file = this.file();
      const host = this.pages().nativeElement;
      untracked(() => void this.draw(file, host));
    });
    // Die Seiten sind gezeichnete Bilder. Beim Vergrößern genügt es, ihre Breite zu ändern.
    effect(() => this.pages().nativeElement.style.setProperty('--zoom', String(this.zoom())));
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  private stop(): void {
    this.turn++;
    void this.task?.destroy();
    this.task = undefined;
  }

  private async draw(file: Blob, host: HTMLElement): Promise<void> {
    this.stop();
    const turn = this.turn;
    this.state.set('loading');
    host.replaceChildren();
    try {
      const [pdfjs, data] = await Promise.all([import('pdfjs-dist'), file.arrayBuffer()]);
      if (turn !== this.turn) return;
      pdfjs.GlobalWorkerOptions.workerSrc = 'pdf/pdf.worker.min.mjs';
      const base = new URL('pdf/', document.baseURI).href;
      this.task = pdfjs.getDocument({
        data,
        cMapUrl: `${base}cmaps/`,
        standardFontDataUrl: `${base}standard_fonts/`,
        wasmUrl: `${base}wasm/`,
        // Fertige Programmteile lässt die Sicherheitsregel der Oberfläche nicht zu. Es gibt sie auch als Skript.
        useWasm: false,
        enableXfa: false,
      });
      const pdf = await this.task.promise;
      const width = Math.max(host.clientWidth, 320);
      for (let number = 1; number <= pdf.numPages; number++) {
        const page = await pdf.getPage(number);
        if (turn !== this.turn) return;
        const plain = page.getViewport({ scale: 1 });
        const wanted = (width / plain.width) * Math.max(devicePixelRatio, 2);
        const scale = Math.min(wanted, Math.sqrt(MAX_PIXELS / (plain.width * plain.height)));
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', `${this.label()}, Seite ${number} von ${pdf.numPages}`);
        await page.render({ canvas, viewport }).promise;
        if (turn !== this.turn) return;
        host.append(canvas);
        this.state.set('ready');
        page.cleanup();
      }
    } catch {
      if (turn === this.turn) this.state.set('failed');
    }
  }
}
