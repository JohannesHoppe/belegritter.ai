import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { errorMessage } from '../../data/api';
import { Push } from '../../phone/push';
import { UiToast } from '../../ui/toast/ui-toast';

/** Benachrichtigungen ein- und ausschalten. Nur am Handy. */
@Component({
  selector: 'app-push-card',
  imports: [MatButtonModule],
  template: `
    @if (push.state() !== 'none') {
      <section class="card" aria-labelledby="push-title" data-testid="push">
        <h2 id="push-title" class="box-title">Benachrichtigungen</h2>
        @switch (push.state()) {
          @case ('home') {
            <p>
              Ich kann mich bei dir melden, wenn ich eine Frage habe. Auf dem iPhone muss ich dafür
              auf deinem Startbildschirm liegen: Tippe in Safari auf „Teilen“ und dann auf „Zum
              Home-Bildschirm“.
            </p>
          }
          @case ('denied') {
            <p>
              Dein Handy zeigt meine Benachrichtigungen nicht an. Du kannst sie in den Einstellungen
              deines Handys wieder erlauben.
            </p>
          }
          @case ('on') {
            <p>Ich melde mich auf diesem Handy, wenn ich eine Frage an dich habe.</p>
            <button
              type="button"
              matButton
              data-testid="push-off"
              [disabled]="pending()"
              (click)="run(false)"
            >
              Ausschalten
            </button>
          }
          @default {
            <p>
              Soll ich mich auf diesem Handy melden, wenn ich eine Frage an dich habe?
              (Push-Notification)
            </p>
            <button
              type="button"
              matButton="filled"
              data-testid="push-on"
              [disabled]="pending()"
              (click)="run(true)"
            >
              Ja, bitte
            </button>
          }
        }
      </section>
    }
  `,
  styles: `
    .card {
      margin-top: 24px;
    }
  `,
})
export class PushCard {
  readonly push = inject(Push);
  private readonly toast = inject(UiToast);
  readonly pending = signal(false);

  constructor() {
    this.push.load().catch(() => undefined);
  }

  async run(on: boolean): Promise<void> {
    this.pending.set(true);
    try {
      await (on ? this.push.turnOn() : this.push.turnOff());
    } catch (error) {
      this.toast.error(
        error instanceof DOMException
          ? 'Das hat nicht geklappt. Versuch es bitte noch einmal.'
          : errorMessage(error),
      );
    } finally {
      this.pending.set(false);
    }
  }
}
