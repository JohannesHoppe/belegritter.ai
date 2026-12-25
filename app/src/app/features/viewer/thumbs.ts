import { Injectable, InjectionToken, effect, inject, signal, untracked } from '@angular/core';
import type { Signal, WritableSignal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Api } from '../../data/api';
import { Live } from '../../data/live';
import { openPdf } from './open-pdf';

/** So breit wird gezeichnet. Das reicht auch für das große Vorschaubild auf einem scharfen Bildschirm. */
const WIDTH = 320;
/** Ein Kassenbon kann sehr lang sein. Zu sehen ist sein oberer Teil. */
const MAX_HEIGHT = 480;
/** Ein Bild braucht wenige Kilobyte. So viele bleiben im Arbeitsspeicher. */
const KEPT = 400;

/** `none`: Es gibt kein Blatt, oder es lässt sich nicht zeigen. */
export type Thumb = { state: 'waiting' | 'none' } | { state: 'ready'; url: string };
type Draw = (file: Blob) => Promise<string>;

function canvasFor(width: number, height: number): [HTMLCanvasElement, number] {
  const scale = WIDTH / width;
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = Math.max(1, Math.min(MAX_HEIGHT, Math.round(height * scale)));
  return [canvas, scale];
}

async function draw(file: Blob): Promise<string> {
  if (file.type === 'application/pdf') {
    const task = await openPdf(file);
    try {
      const page = await (await task.promise).getPage(1);
      const plain = page.getViewport({ scale: 1 });
      const [canvas, scale] = canvasFor(plain.width, plain.height);
      await page.render({ canvas, viewport: page.getViewport({ scale }) }).promise;
      return canvas.toDataURL('image/jpeg', 0.8);
    } finally {
      await task.destroy();
    }
  }
  const image = await createImageBitmap(file);
  try {
    const [canvas, scale] = canvasFor(image.width, image.height);
    canvas.getContext('2d')?.drawImage(image, 0, 0, WIDTH, image.height * scale);
    return canvas.toDataURL('image/jpeg', 0.8);
  } finally {
    image.close();
  }
}
export const DRAW_THUMB = new InjectionToken<Draw>('DRAW_THUMB', { factory: () => draw });

/**
 * Vorschaubilder der Belege. Jedes braucht zwei Abrufe bei Lexware, und dort sind nur zwei je Sekunde erlaubt.
 * Deshalb kommt immer nur eines dran, nur was gerade zu sehen ist, und nie, während eine Aufgabe läuft.
 */
@Injectable({ providedIn: 'root' })
export class Thumbs {
  private readonly api = inject(Api);
  private readonly live = inject(Live);
  private readonly draw = inject(DRAW_THUMB);
  private readonly known = new Map<string, WritableSignal<Thumb>>();
  private readonly queue: string[] = [];
  private loading = false;

  constructor() {
    effect(() => {
      if (!this.live.busy()) untracked(() => void this.next());
    });
  }

  of(id: string): Signal<Thumb> {
    const known = this.known.get(id);
    if (known) return known;
    const thumb = signal<Thumb>({ state: 'waiting' });
    this.known.set(id, thumb);
    return thumb;
  }

  /** Dieser Beleg ist jetzt zu sehen. */
  want(id: string): void {
    if (this.queue.includes(id) || this.of(id)().state !== 'waiting') return;
    this.queue.push(id);
    void this.next();
  }

  /** Er ist nicht mehr zu sehen, etwa weil der Nutzer weitergeblättert hat. */
  drop(id: string): void {
    const at = this.queue.indexOf(id);
    if (at >= 0) this.queue.splice(at, 1);
  }

  private async next(): Promise<void> {
    if (this.loading || this.live.busy()) return;
    const id = this.queue.shift();
    if (id === undefined) return;
    this.loading = true;
    let thumb: Thumb;
    try {
      const file = await firstValueFrom(this.api.documentFile(id, 0));
      thumb = { state: 'ready', url: await this.draw(file) };
    } catch {
      // Den Grund nennt die Ansicht im Großen. Hier bleibt es beim Zeichen für einen Beleg.
      thumb = { state: 'none' };
    }
    this.loading = false;
    this.keep(id, thumb);
    void this.next();
  }

  private keep(id: string, thumb: Thumb): void {
    const known = this.known.get(id) ?? signal<Thumb>(thumb);
    known.set(thumb);
    this.known.delete(id);
    this.known.set(id, known);
    const oldest = this.known.keys().next().value;
    if (this.known.size > KEPT && oldest !== undefined) this.known.delete(oldest);
  }
}
