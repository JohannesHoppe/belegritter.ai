import {
  Component,
  InjectionToken,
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
import type { PDFDocumentLoadingTask, PDFPageProxy, PageViewport, RenderTask } from 'pdfjs-dist';
import { openPdf } from './open-pdf';

/** Mehr Bildpunkte je Seite bringen am Bildschirm nichts und kosten viel Speicher. */
const MAX_PIXELS = 12_000_000;

/** Öffnet ein PDF; Tests setzen hier eine Attrappe ein. */
export const OPEN_PDF = new InjectionToken<typeof openPdf>('OPEN_PDF', {
  providedIn: 'root',
  factory: () => openPdf,
});

/** Eine Seite samt Zeichnung, solange sie in der Nähe ist. */
interface Sheet {
  page: PDFPageProxy;
  viewport: PageViewport;
  drawing?: RenderTask;
}

/** Alle Seiten eines PDFs untereinander, so breit wie der Platz mal `zoom`. Gezeichnet wird in dieser Oberfläche, Programme und Links im PDF bleiben wirkungslos. Eine gezeichnete Seite belegt bis zu 48 MB, deshalb gibt es nur die in der Nähe des Sichtbaren. */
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
  /** Wer rückwärts in diese Datei blättert, landet auf ihrem letzten Blatt. */
  readonly fromEnd = input(false);

  readonly count = signal(0);
  /** Das Blatt, das gerade zu lesen ist, ab 0 gezählt. */
  readonly current = signal(0);

  private readonly pages = viewChild.required<ElementRef<HTMLElement>>('pages');
  readonly state = signal<'loading' | 'ready' | 'failed'>('loading');
  private task: PDFDocumentLoadingTask | undefined;
  private readonly open = inject(OPEN_PDF);
  private turn = 0;
  private readonly sheets = new Map<Element, Sheet>();
  private near: IntersectionObserver | undefined;
  /** Dieses Blatt ist gewünscht, aber noch nicht da. */
  private awaited = -1;
  /** Nach dem Blättern gilt das gewünschte Blatt, auch wenn das letzte zu kurz ist, um ganz nach oben zu rücken. */
  private turned = false;

  constructor() {
    effect(() => {
      const file = this.file();
      const host = this.pages().nativeElement;
      untracked(() => void this.draw(file, host));
    });
    // Die Seiten sind gezeichnete Bilder. Beim Vergrößern genügt es, ihre Breite zu ändern.
    effect(() => this.pages().nativeElement.style.setProperty('--zoom', String(this.zoom())));
    // Gescrollt wird je nach Breite im Blatt oder im ganzen Fenster. Beides kommt nur in der Fangphase hier an.
    const follow = () => this.follow();
    document.addEventListener('scroll', follow, { capture: true, passive: true });
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('scroll', follow, { capture: true });
      this.stop();
    });
  }

  show(index: number): void {
    this.current.set(index);
    const sheet = this.pages().nativeElement.children[index];
    this.awaited = sheet ? -1 : index;
    if (!sheet) return;
    this.turned = true;
    sheet.scrollIntoView({ block: 'start', inline: 'nearest' });
  }

  private follow(): void {
    if (this.turned || this.awaited >= 0) {
      this.turned = false;
      return;
    }
    const sheets = [...this.pages().nativeElement.children];
    const middle = window.innerHeight / 2;
    const read = sheets.filter((sheet) => sheet.getBoundingClientRect().top <= middle).length;
    if (sheets.length > 0) this.current.set(Math.max(0, read - 1));
  }

  private stop(): void {
    this.turn++;
    this.near?.disconnect();
    this.sheets.clear();
    void this.task?.destroy();
    this.task = undefined;
  }

  /** Zeichnet, was in die Nähe kommt, und gibt frei, was sich entfernt. Der Platz bleibt, sonst spränge die Ansicht. */
  private look(entries: IntersectionObserverEntry[]): void {
    for (const { target, isIntersecting } of entries) {
      const sheet = this.sheets.get(target);
      if (!sheet || !(target instanceof HTMLCanvasElement)) continue;
      if (!isIntersecting) {
        sheet.drawing?.cancel();
        delete sheet.drawing;
        target.width = 0;
        target.height = 0;
      } else if (!sheet.drawing) {
        target.width = Math.floor(sheet.viewport.width);
        target.height = Math.floor(sheet.viewport.height);
        const drawing = sheet.page.render({ canvas: target, viewport: sheet.viewport });
        sheet.drawing = drawing;
        drawing.promise.then(
          () => sheet.page.cleanup(),
          () => {
            // Abgebrochen hat er selbst, dann ist die Seite schon weg oder wird neu gezeichnet.
            if (sheet.drawing === drawing) this.state.set('failed');
          },
        );
      }
    }
  }

  private async draw(file: Blob, host: HTMLElement): Promise<void> {
    this.stop();
    const turn = this.turn;
    this.state.set('loading');
    host.replaceChildren();
    this.count.set(0);
    this.current.set(0);
    this.awaited = -1;
    try {
      const task = await this.open(file);
      if (turn !== this.turn) return void task.destroy();
      this.task = task;
      const pdf = await task.promise;
      if (turn !== this.turn) return;
      this.count.set(pdf.numPages);
      if (this.fromEnd() && pdf.numPages > 1) this.show(pdf.numPages - 1);
      const near = new IntersectionObserver((entries) => this.look(entries), {
        rootMargin: '100%',
      });
      this.near = near;
      const width = Math.max(host.clientWidth, 320);
      for (let number = 1; number <= pdf.numPages; number++) {
        const page = await pdf.getPage(number);
        if (turn !== this.turn) return;
        const plain = page.getViewport({ scale: 1 });
        const wanted = (width / plain.width) * Math.max(devicePixelRatio, 2);
        const scale = Math.min(wanted, Math.sqrt(MAX_PIXELS / (plain.width * plain.height)));
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = 0;
        canvas.height = 0;
        canvas.style.aspectRatio = `${viewport.width} / ${viewport.height}`;
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', `${this.label()}, Seite ${number} von ${pdf.numPages}`);
        this.sheets.set(canvas, { page, viewport });
        host.append(canvas);
        near.observe(canvas);
        this.state.set('ready');
        if (this.awaited === number - 1) this.show(number - 1);
      }
    } catch {
      if (turn === this.turn) this.state.set('failed');
    }
  }
}
