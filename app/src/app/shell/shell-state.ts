import { DOCUMENT, DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { LexwareView } from '../data/lexware-view';
import { readStored, writeStored } from '../shared/device-storage';
import { UiBreakpoints } from '../ui/breakpoints';

/** Ab dieser Fensterbreite passt die Live-Spalte neben Navigation und Inhalt. */
const LIVE_BESIDE = 1280;
/** So breit ist die Navigation, ausgeklappt und als Symbolleiste (`shell.scss`). */
const NAV = 264;
const RAIL = 76;
/** Schmaler lässt sich weder mit dem Belegritter sprechen noch in Lexware etwas lesen. */
const TALK = 380;
const LEXWARE = 640;
/** Darunter werden Listen eng, und die Navigation macht Platz. */
const ROOMY = 480;
const HALF = 0.5;

/** Wie sich Navigation, Belegritter und rechte Spalte das Fenster teilen. Rechts steht die Live-Spalte oder, sobald es in der Desktop-Anwendung offen ist, Lexware selbst. Was der Nutzer wählt, bleibt gespeichert. */
@Injectable({ providedIn: 'root' })
export class ShellState {
  private readonly bp = inject(UiBreakpoints);
  private readonly view = inject(LexwareView);
  private readonly window = inject(DOCUMENT).defaultView;
  private readonly width = signal(this.window?.innerWidth ?? LIVE_BESIDE);

  /** Rechts steht Lexware selbst. */
  readonly lexware = computed(() => this.view.shown() !== null);
  /** Lexware passt neben den Belegritter. Sonst wechselt der Nutzer zwischen beiden. */
  readonly fits = computed(() => this.width() >= (this.bp.desktop() ? RAIL : 0) + TALK + LEXWARE);
  readonly liveBeside = computed(() =>
    this.lexware() ? this.fits() : this.width() >= LIVE_BESIDE,
  );

  private readonly pinned = signal(readStored('liveOpen') !== '0');
  /** Neben dem Inhalt steht die Spalte von Haus aus. Als Schublade ist sie anfangs zu, sonst verdeckte sie beim Öffnen den Inhalt. */
  private readonly drawer = signal(false);
  readonly liveOpen = computed(() => (this.liveBeside() ? this.pinned() : this.drawer()));

  readonly full = signal(false);
  /** Lexware nimmt alles außer der Navigation ein. */
  readonly alone = computed(
    () => this.lexware() && this.liveOpen() && (this.full() || !this.fits()),
  );
  /** Beide stehen nebeneinander, und dazwischen lässt sich ziehen. */
  readonly split = computed(() => this.lexware() && this.liveOpen() && !this.alone());

  /** Der Anteil von Lexware an der Fensterbreite. */
  readonly share = signal(Number(readStored('lexwareShare')) || HALF);
  private readonly wanted = computed(() =>
    Math.max(LEXWARE, Math.min(this.share() * this.width(), this.width() - RAIL - TALK)),
  );

  private readonly collapsed = signal(readStored('navCollapsed') === '1');
  /** Wird es eng, klappt die Navigation von selbst ein. Hat der Nutzer sie danach aufgeklappt, bleibt sie offen, solange sie passt. */
  private readonly unfolded = signal(false);
  readonly navFits = computed(
    () => !this.alone() && (!this.split() || this.width() >= NAV + TALK + LEXWARE),
  );
  readonly rail = computed(
    () =>
      this.bp.desktop() &&
      (this.collapsed() ||
        !this.navFits() ||
        (this.split() && !this.unfolded() && this.width() - NAV - this.wanted() < ROOMY)),
  );
  private readonly nav = computed(() => (!this.bp.desktop() ? 0 : this.rail() ? RAIL : NAV));

  /** Die Breite von Lexware in Pixeln; `null` überlässt sie dem Stylesheet. */
  readonly lexwareWidth = computed(() => {
    if (!this.lexware()) return null;
    if (!this.fits()) return this.width();
    if (this.full()) return this.width() - this.nav();
    return Math.round(Math.min(this.wanted(), this.width() - this.nav() - TALK));
  });

  constructor() {
    const resized = () => this.width.set(this.window?.innerWidth ?? LIVE_BESIDE);
    this.window?.addEventListener('resize', resized);
    inject(DestroyRef).onDestroy(() => this.window?.removeEventListener('resize', resized));
  }

  setLive(open: boolean): void {
    this.full.set(false);
    if (!this.liveBeside()) {
      this.drawer.set(open);
      return;
    }
    this.pinned.set(open);
    writeStored('liveOpen', open ? '1' : '0');
  }

  toggleNav(): void {
    const open = this.rail();
    this.collapsed.set(!open);
    this.unfolded.set(open);
    writeStored('navCollapsed', open ? '0' : '1');
  }

  /** `x` ist die Stelle im Fenster, an der Lexware beginnen soll. */
  drag(x: number): void {
    this.divide((this.width() - x) / this.width());
  }
  nudge(step: number): void {
    this.divide((this.lexwareWidth() ?? 0) / this.width() + step);
  }
  halve(): void {
    this.divide(HALF);
  }

  private divide(share: number): void {
    const width = this.width();
    const least = LEXWARE / width;
    this.share.set(Math.max(least, Math.min(share, (width - RAIL - TALK) / width)));
    writeStored('lexwareShare', String(this.share()));
  }
}
