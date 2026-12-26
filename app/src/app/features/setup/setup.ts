import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { firstValueFrom } from 'rxjs';
import type { AssistantSetup } from '@protocol';
import { Api, errorMessage } from '../../data/api';
import { Connection } from '../../data/connection';
import { UiPage } from '../../ui/page/ui-page';
import { AssistantChoice } from '../assistant/assistant-choice';

/** Vor allem anderen: KI wählen, bei Lexware anmelden, los. Steht ohne Navigation da, weil es noch nichts zu zeigen gibt. */
@Component({
  selector: 'app-setup',
  imports: [
    NgTemplateOutlet,
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressBarModule,
    AssistantChoice,
    UiPage,
  ],
  templateUrl: './setup.html',
  styleUrl: './setup.scss',
})
export class SetupPage {
  readonly connection = inject(Connection);
  /** Nach einem gescheiterten Versuch genügt oft ein neuer; einen anderen Schlüssel gibt es nur auf Wunsch. */
  readonly otherKey = signal(false);
  /** Für alle, die sich lieber selbst einen Schlüssel holen. */
  readonly byHand = signal(false);

  private readonly api = inject(Api);
  readonly assistant = signal<AssistantSetup | undefined>(undefined);
  readonly assistantError = signal('');
  private readonly later = signal(false);
  /** Ist nur der Zugang zu Lexware abgelaufen, geht es gleich dort weiter. */
  readonly step = computed(() => {
    if (this.later() || this.otherKey() || this.connection.setup()?.message) return 'lexware';
    const setup = this.assistant();
    return setup ? (setup.state === 'on' ? 'lexware' : 'ai') : 'unknown';
  });

  /** Dann fehlt nur noch der Schlüssel. */
  readonly signedIn = computed(() =>
    ['agree', 'create'].includes(this.connection.setup()?.waiting ?? ''),
  );

  readonly key = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/^\s*[\x21-\x7e]{10,500}\s*$/)],
  });

  constructor() {
    effect(() => {
      if (this.connection.setup()?.state === 'missing') untracked(() => void this.load());
    });
  }

  async load(): Promise<void> {
    if (this.assistant()) return;
    this.assistantError.set('');
    try {
      this.assistant.set(await firstValueFrom(this.api.assistant()));
    } catch (error) {
      this.assistantError.set(errorMessage(error));
    }
  }

  skipAssistant(): void {
    this.later.set(true);
  }

  submit(event: Event): void {
    event.preventDefault();
    this.key.markAsTouched();
    if (this.key.invalid || this.connection.pending()) return;
    void this.connection.open(this.key.value.trim());
  }
}
