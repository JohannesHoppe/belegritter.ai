import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { firstValueFrom } from 'rxjs';
import type { AiChoices, AiProvider } from '@protocol';
import { Api, errorMessage } from '../../data/api';
import { Books } from '../../data/books';
import { UiSheetRef } from '../../ui/sheet/ui-sheet';
import { UiSheetFrame } from '../../ui/sheet/ui-sheet-frame';
import { UiToast } from '../../ui/toast/ui-toast';

/** Aussuchen, womit der Assistent denkt. Wohin das Gespräch geht, steht über dem Schlüssel; der Knopf ist das Ja dazu. */
@Component({
  selector: 'app-assistant-sheet',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressBarModule,
    MatSelectModule,
    UiSheetFrame,
  ],
  templateUrl: './assistant-sheet.html',
  styleUrl: './assistant-sheet.scss',
})
export class AssistantSheet {
  private readonly api = inject(Api);
  private readonly books = inject(Books);
  private readonly toast = inject(UiToast);
  private readonly ref = inject<UiSheetRef<AssistantSheet>>(UiSheetRef);

  readonly current = computed(() => {
    const setup = this.books.assistant.value();
    return setup?.state === 'on' ? setup : undefined;
  });
  readonly choices = signal<AiChoices | undefined>(undefined);
  readonly provider = signal<AiProvider | undefined>(undefined);
  /** Leer: Der Nutzer schreibt die Kennung selbst. */
  readonly model = signal<string | undefined>(undefined);
  readonly company = computed(() => this.choices()?.cloud.find((c) => c.id === this.provider()));
  readonly models = computed(() => this.company()?.models ?? this.choices()?.local ?? []);
  readonly keyKnown = computed(() => this.current()?.provider === this.provider());
  readonly dollarsPerDay = computed(() => this.current()?.dollarsPerDay ?? 2);
  readonly ready = computed(() => this.model() !== undefined);

  readonly other = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/^\s*[\w.:/@-]{1,120}\s*$/)],
  });
  readonly key = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/^\s*[\x21-\x7e]{10,500}\s*$/)],
  });
  readonly pending = signal(false);
  readonly error = signal('');

  constructor() {
    void this.load();
  }

  /** Holt die Auswahl, auch noch einmal, nachdem der Nutzer ein Modell geladen hat. */
  async load(): Promise<void> {
    this.error.set('');
    try {
      this.choices.set(await firstValueFrom(this.api.aiChoices()));
      const provider = this.provider() ?? this.current()?.provider;
      if (provider) this.choose(provider);
    } catch (error) {
      this.error.set(errorMessage(error));
    }
  }

  choose(provider: AiProvider): void {
    this.provider.set(provider);
    this.error.set('');
    this.key.reset();
    const current = this.current()?.provider === provider ? this.current() : undefined;
    const known = this.models().find((m) => m.id === current?.modelId || m.name === current?.model);
    // Ein Modell, das nicht in der Liste steht, hat der Nutzer selbst eingetragen.
    const own = current && !current.local && !known;
    this.other.setValue(own ? current.modelId : '');
    this.model.set(own ? '' : (known ?? this.models()[0])?.id);
  }

  close(): void {
    this.ref.close();
  }

  async submit(event: Event): Promise<void> {
    event.preventDefault();
    const provider = this.provider();
    const listed = this.model();
    if (this.pending() || !provider || listed === undefined) return;
    const withKey = !!this.company() && !this.keyKnown();
    this.key.markAsTouched();
    this.other.markAsTouched();
    if ((withKey && this.key.invalid) || (listed === '' && this.other.invalid)) return;
    this.pending.set(true);
    this.error.set('');
    try {
      const setup = await firstValueFrom(
        this.api.connectAssistant({
          provider,
          model: listed || this.other.value.trim(),
          ...(withKey ? { key: this.key.value.trim() } : {}),
          agreed: true,
        }),
      );
      this.books.assistant.reload();
      if (!setup.message) this.toast.success('Der Assistent ist da. Schreib ihm im Gespräch.');
      this.ref.close();
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.pending.set(false);
    }
  }
}
