import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { firstValueFrom } from 'rxjs';
import type { AssistantSetup, BusinessInfo } from '@protocol';
import { Api, errorMessage } from '../../data/api';
import { Connection } from '../../data/connection';
import { UiPage } from '../../ui/page/ui-page';
import { AssistantChoice } from '../assistant/assistant-choice';
import { BusinessChoice } from '../business/business-choice';

/** Vor allem anderen: sagen, was man macht, KI wählen, bei Lexware anmelden, los. Steht ohne Navigation da, weil es noch nichts zu zeigen gibt. */
@Component({
  selector: 'app-setup',
  imports: [
    MatIconModule,
    NgTemplateOutlet,
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressBarModule,
    AssistantChoice,
    BusinessChoice,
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

  /** Ausprobieren mit erfundenen Belegen oder gleich mit dem eigenen Lexware. Offen, solange der Nutzer noch nichts gewählt hat. */
  readonly way = signal<'try' | 'real' | undefined>(undefined);

  private readonly api = inject(Api);
  readonly assistant = signal<AssistantSetup | undefined>(undefined);
  readonly business = signal<BusinessInfo | undefined>(undefined);
  readonly loadError = signal('');
  /** Ist nur der Zugang zu Lexware abgelaufen, geht es gleich dort weiter. */
  readonly step = computed(() => {
    if (this.otherKey() || this.connection.setup()?.message) return 'lexware';
    const setup = this.assistant();
    const business = this.business();
    if (!setup || !business) return 'unknown';
    // Zuerst das Geschäft: Davon hängt ab, welche KI der Belegritter empfiehlt.
    if (business.trades.length === 0 && !business.text) return this.way() ? 'business' : 'way';
    // Ohne KI versteht er keinen Satz. Deshalb kommt sie auch vor dem Übungsbetrieb.
    return setup.state !== 'on' ? 'ai' : 'lexware';
  });

  /** Dann fehlt nur noch der Schlüssel. */
  readonly signedIn = computed(() =>
    ['agree', 'create'].includes(this.connection.setup()?.waiting ?? ''),
  );

  readonly title = computed(() => {
    if (this.signedIn()) return 'Du bist angemeldet';
    return this.byHand() ? 'Hol dir einen Schlüssel' : 'Melde dich bei Lexware an';
  });

  readonly key = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/^\s*[\x21-\x7e]{10,500}\s*$/)],
  });

  constructor() {
    const page = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const injector = inject(Injector);
    let shown = 'unknown';
    // Beim nächsten Schritt lesen Tastatur und Vorleseprogramm bei der neuen Überschrift weiter.
    effect(() => {
      const step = this.step();
      if (shown !== 'unknown' && step !== shown)
        afterNextRender(
          () => {
            const title = page.querySelector<HTMLElement>('h1');
            title?.setAttribute('tabindex', '-1');
            title?.focus();
          },
          { injector },
        );
      shown = step;
    });
    // Wer ausprobieren will, hat mit der KI alles beisammen. Scheitert das Öffnen, steht der Knopf dafür im nächsten Schritt.
    effect(() => {
      if (this.way() === 'try' && this.step() === 'lexware')
        untracked(() => void this.connection.practise().then(() => this.way.set('real')));
    });
    effect(() => {
      if (this.connection.setup()?.state === 'missing') untracked(() => void this.load());
    });
  }

  async load(): Promise<void> {
    if (this.assistant()) return;
    this.loadError.set('');
    try {
      const [assistant, business] = await Promise.all([
        firstValueFrom(this.api.assistant()),
        firstValueFrom(this.api.business()),
      ]);
      this.assistant.set(assistant);
      this.business.set(business);
    } catch (error) {
      this.loadError.set(errorMessage(error));
    }
  }

  submit(event: Event): void {
    event.preventDefault();
    this.key.markAsTouched();
    if (this.key.invalid || this.connection.pending()) return;
    void this.connection.open(this.key.value.trim());
  }
}
