import { Component, DestroyRef, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Api, errorMessage } from '../data/api';
import { RecordingWatch } from './recording-watch';
import { UiToast } from '../ui/toast/ui-toast';

/** Nur bei der Entwicklung zu sehen: Alles wird mitgeschnitten, und hier kommen Anmerkungen dazu. */
@Component({
  selector: 'app-recording-bar',
  imports: [MatButton, MatIconModule],
  template: `
    <mat-icon class="icon-18" svgIcon="visibility" aria-hidden="true" />
    <strong>Mitschnitt für die Entwicklung</strong>
    <form (submit)="$event.preventDefault(); save(field.value)">
      <input
        #field
        type="text"
        maxlength="2000"
        autocomplete="off"
        aria-label="Anmerkung zum Mitschnitt"
        placeholder="Was lief gerade gut oder schief?"
        data-testid="remark-text"
        [value]="text()"
        (input)="text.set(field.value)"
      />
      <button
        type="submit"
        matButton
        data-testid="remark-save"
        [disabled]="saving() || !text().trim()"
      >
        Anmerken
      </button>
    </form>
  `,
  styleUrl: './recording-bar.scss',
  host: { 'data-testid': 'recording', role: 'region', 'aria-label': 'Mitschnitt' },
})
export class RecordingBar {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly toast = inject(UiToast);

  constructor() {
    inject(RecordingWatch).start(inject(DestroyRef));
  }

  readonly text = signal('');
  readonly saving = signal(false);

  async save(value: string): Promise<void> {
    const text = value.trim();
    if (!text || this.saving()) return;
    this.saving.set(true);
    try {
      await firstValueFrom(this.api.remark({ text, page: this.router.url }));
      this.text.set('');
      this.toast.success('Angemerkt.');
    } catch (error) {
      this.toast.error(errorMessage(error));
    } finally {
      this.saving.set(false);
    }
  }
}
