import {
  Component,
  OnInit,
  booleanAttribute,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { firstValueFrom } from 'rxjs';
import type { AiChoices, AiProvider, AssistantSetup } from '@protocol';
import { Api, errorMessage } from '../../data/api';
import { Flag } from '../../ui/flag/flag';
import { ContractHint } from './contract-hint';

/** Aussuchen, womit der Assistent denkt. Wohin das Gespräch geht, steht über dem Schlüssel; der Knopf dazu ist das Ja und gehört dem Formular drumherum. */
@Component({
  selector: 'app-assistant-choice',
  imports: [
    MatIconModule,
    ContractHint,
    Flag,
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressBarModule,
    MatSelectModule,
  ],
  templateUrl: './assistant-choice.html',
  styleUrls: ['../../ui/tiles.scss', './assistant-choice.scss'],
})
export class AssistantChoice implements OnInit {
  private readonly api = inject(Api);

  readonly setup = input<AssistantSetup>();
  /** Beim ersten Start bleibt das vorausgewählte Modell. Wechseln lässt es sich unter „Dein Assistent“. */
  readonly simple = input(false, { transform: booleanAttribute });
  /** Vorausgewählt, solange der Nutzer noch keine KI hat. */
  readonly prefer = input<AiProvider>();
  readonly done = output<AssistantSetup>();
  readonly current = computed(() => {
    const setup = this.setup();
    return setup?.state === 'on' ? setup : undefined;
  });
  readonly choices = signal<AiChoices | undefined>(undefined);
  readonly provider = signal<AiProvider | undefined>(undefined);
  /** Leer: Der Nutzer schreibt die Kennung selbst. */
  readonly model = signal<string | undefined>(undefined);
  readonly company = computed(() => this.choices()?.cloud.find((c) => c.id === this.provider()));
  readonly models = computed(() => this.company()?.models ?? this.choices()?.local ?? []);
  /** Der Anbieter hat den bisherigen Schlüssel abgelehnt, oder der Nutzer hat ihn dort ersetzt. */
  readonly replacing = signal(false);
  readonly keyKnown = computed(
    () => this.current()?.provider === this.provider() && !this.replacing(),
  );
  readonly ready = computed(() => this.model() !== undefined);

  readonly other = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/^\s*[\w.:/@-]{1,120}\s*$/)],
  });
  private readonly typed = toSignal(this.other.valueChanges, { initialValue: '' });
  readonly key = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/^\s*[\x21-\x7e]{10,500}\s*$/)],
  });
  /** Die Seite, auf der sich der Nutzer gerade beim Anbieter anmeldet. */
  readonly waiting = signal<string | undefined>(undefined);
  /** Für ein selbst eingetragenes kostenloses Modell gilt dasselbe wie für das kostenlose in der Liste. */
  private readonly chosen = computed(() =>
    this.model() === '' && this.typed().trim().endsWith(':free')
      ? this.models().find((m) => m.id.endsWith(':free'))?.id
      : this.model(),
  );
  /** Was mit dem Gespräch geschieht. Das kann vom Modell abhängen. */
  readonly data = computed(
    () => this.models().find((m) => m.id === this.chosen())?.data ?? this.company()?.data,
  );
  readonly pending = signal(false);
  readonly error = signal('');

  ngOnInit(): void {
    void this.load();
  }

  /** Holt die Auswahl, auch noch einmal, nachdem der Nutzer ein Modell geladen hat. */
  async load(): Promise<void> {
    this.error.set('');
    try {
      this.choices.set(await firstValueFrom(this.api.aiChoices()));
      const provider = this.provider() ?? this.current()?.provider ?? this.prefer();
      if (provider) this.choose(provider);
    } catch (error) {
      this.error.set(errorMessage(error));
    }
  }

  choose(provider: AiProvider): void {
    this.waiting.set(undefined);
    this.provider.set(provider);
    this.replacing.set(false);
    this.error.set('');
    this.key.reset();
    const current = this.current()?.provider === provider ? this.current() : undefined;
    const known = this.models().find((m) => m.id === current?.modelId || m.name === current?.model);
    // Ein Modell, das nicht in der Liste steht, hat der Nutzer selbst eingetragen.
    const own = current && !current.local && !known;
    this.other.setValue(own ? current.modelId : '');
    this.model.set(own ? '' : (known ?? this.models()[0])?.id);
  }

  async submit(event: Event): Promise<void> {
    event.preventDefault();
    const provider = this.provider();
    const listed = this.model();
    if (this.pending() || !provider || listed === undefined) return;
    const withKey = !!this.company() && !this.company()?.signIn && !this.keyKnown();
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
      if (setup.waiting) return await this.signIn(setup.waiting);
      this.done.emit(setup);
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.pending.set(false);
    }
  }

  /** Die Seite des Anbieters geht im Browser auf. Danach geht es hier von selbst weiter. */
  private async signIn(url: string): Promise<void> {
    this.waiting.set(url);
    window.open(url, '_blank', 'noopener,noreferrer');
    // Solange der Nutzer sich anmeldet, darf er es sich hier anders überlegen.
    this.pending.set(false);
    try {
      const setup = await firstValueFrom(this.api.signedIn());
      if (this.waiting() === url) this.done.emit(setup);
    } catch (error) {
      if (this.waiting() === url) this.error.set(errorMessage(error));
    } finally {
      if (this.waiting() === url) this.waiting.set(undefined);
    }
  }
}
