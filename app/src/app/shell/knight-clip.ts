import {
  Component,
  ElementRef,
  afterRenderEffect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { KnightTalk } from './knight-talk';

/** So lange bleibt er nach dem letzten Satz noch stehen. */
const STAYS = 4000;

/** Der Belegritter in der Ecke: sein Film, daneben als Text, was er sagt. */
@Component({
  selector: 'app-knight-clip',
  imports: [MatButtonModule, MatIconModule],
  template: `
    <video
      #film
      playsinline
      width="434"
      height="600"
      aria-hidden="true"
      [muted]="!talk.sound()"
      [poster]="'clips/' + clip() + '.webp'"
      [src]="'clips/' + clip() + '.mp4'"
      (ended)="leaveSoon()"
      (error)="talk.close()"
      (loadedmetadata)="read(film)"
    >
      <track kind="captions" srclang="de" default [src]="'clips/' + clip() + '.vtt'" />
    </video>
    <div class="side">
      <p class="line" role="status" data-testid="knight-line">{{ line() }}</p>
      <div class="actions">
        <button
          type="button"
          matIconButton
          class="sound"
          [attr.aria-label]="talk.sound() ? 'Ton aus' : 'Ton an'"
          [title]="talk.sound() ? 'Ton aus' : 'Ton an'"
          data-testid="knight-sound"
          (click)="toggleSound()"
        >
          <mat-icon [svgIcon]="talk.sound() ? 'volume_up' : 'volume_off'" aria-hidden="true" />
        </button>
        @if (talk.byItself()) {
          <button type="button" matButton data-testid="knight-quiet" (click)="talk.quiet()">
            Nicht mehr zeigen
          </button>
        }
      </div>
    </div>
    <button
      type="button"
      matIconButton
      class="close"
      aria-label="Erklärung schließen"
      title="Erklärung schließen"
      data-testid="knight-close"
      (click)="talk.close()"
    >
      <mat-icon svgIcon="close" aria-hidden="true" />
    </button>
  `,
  styles: `
    :host {
      position: absolute;
      z-index: 2;
      right: 24px;
      bottom: 24px;
      display: flex;
      gap: 16px;
      box-sizing: border-box;
      width: min(380px, calc(100% - 32px));
      padding: 16px;
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: var(--mat-sys-corner-large);
      background: var(--mat-sys-surface);
      box-shadow: var(--mat-sys-level3);
    }

    video {
      flex: none;
      width: 130px;
      height: auto;
      align-self: center;
    }

    .side {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 8px;
      min-width: 0;
    }

    /* Der Platz steht von Anfang an fest, sonst wandern die Knöpfe mit jedem Satz. */
    .line {
      flex: 1;
      min-height: 4.5em;
      margin: 0;
      padding-right: 32px;
      font: var(--mat-sys-body-large);
    }

    .actions {
      display: flex;
      align-items: center;
      gap: 4px;
    }

    .sound {
      flex: none;
      background: var(--mat-sys-on-surface);
      color: var(--mat-sys-surface);
    }

    .close {
      position: absolute;
      top: 4px;
      right: 4px;
    }
  `,
})
export class KnightClip {
  readonly talk = inject(KnightTalk);
  readonly clip = input.required<string>();
  readonly line = signal('');
  private readonly film = viewChild.required<ElementRef<HTMLVideoElement>>('film');
  private leaving: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    // Erst wenn Film und Ton im Element stehen: Solange es nicht stumm ist, lässt der Browser es nicht von selbst beginnen.
    afterRenderEffect((onCleanup) => {
      this.clip();
      untracked(() => this.start());
      onCleanup(() => clearTimeout(this.leaving));
    });
  }

  /** Der Satz steht neben dem Film statt darin und bleibt stehen, bis der nächste kommt. */
  read(film: HTMLVideoElement): void {
    const track = film.textTracks[0];
    if (!track) return;
    track.mode = 'hidden';
    track.oncuechange = () => {
      const cue = track.activeCues?.[0];
      if (cue instanceof VTTCue) this.line.set(cue.text);
    };
  }

  /** Wer den Ton einschaltet, hört ihn von Anfang an. */
  toggleSound(): void {
    const on = !this.talk.sound();
    this.talk.setSound(on);
    if (on) this.start();
  }

  leaveSoon(): void {
    this.leaving = setTimeout(() => this.talk.close(), STAYS);
  }

  private start(): void {
    clearTimeout(this.leaving);
    this.line.set('');
    const film = this.film().nativeElement;
    film.currentTime = 0;
    // Lässt ein Browser Ton ohne Klick nicht zu, spricht er stumm weiter. Der Text steht daneben.
    const failed = (error: unknown): void => {
      const why = error instanceof DOMException ? error.name : '';
      // Ein neuer Film oder der eingeschaltete Ton hat diesen Beginn nur abgelöst.
      if (why === 'AbortError') return;
      if (why !== 'NotAllowedError' || film.muted) {
        this.talk.close();
        return;
      }
      this.talk.sound.set(false);
      film.muted = true;
      film.play().catch(failed);
    };
    film.play().catch(failed);
  }
}
