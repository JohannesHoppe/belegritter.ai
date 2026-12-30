import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { errorMessage } from '../../data/api';
import { PhoneLink } from '../../phone/phone-link';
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
              auf deinem Startbildschirm liegen.
            </p>
            <button
              type="button"
              matButton="filled"
              data-testid="push-install"
              [disabled]="pending()"
              (click)="install()"
            >
              Zeig mir, wie das geht
            </button>
            @if (push.first()) {
              <button
                type="button"
                matButton
                data-testid="push-no"
                [disabled]="pending()"
                (click)="push.decline()"
              >
                Nein, danke
              </button>
            }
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
            @if (push.first()) {
              <button
                type="button"
                matButton
                data-testid="push-no"
                [disabled]="pending()"
                (click)="push.decline()"
              >
                Nein, danke
              </button>
            }
          }
        }
      </section>
    }
  `,
  styles: `
    .card {
      margin-block: 24px;
    }
  `,
})
export class PushCard {
  readonly push = inject(Push);
  private readonly link = inject(PhoneLink);
  private readonly toast = inject(UiToast);
  readonly pending = signal(false);

  run(on: boolean): Promise<void> {
    return this.busy(() => (on ? this.push.turnOn() : this.push.turnOff()));
  }

  install(): Promise<void> {
    return this.busy(() => this.link.install());
  }

  private async busy(work: () => Promise<void>): Promise<void> {
    this.pending.set(true);
    try {
      await work();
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
