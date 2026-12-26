import {
  afterRenderEffect,
  Component,
  computed,
  type ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { Router } from '@angular/router';
import { firstValueFrom, type Observable } from 'rxjs';
import type { AssistantSetup } from '@protocol';
import { Api, errorMessage } from '../../data/api';
import { Books } from '../../data/books';
import { dollars } from '../../shared/format';
import { scrollToView } from '../../shared/scroll';
import { UiConfirm } from '../../ui/confirm/ui-confirm';
import { UiSheet } from '../../ui/sheet/ui-sheet';
import { UiToast } from '../../ui/toast/ui-toast';
import { BusinessSheet } from '../business/business-sheet';
import { LoadError } from '../shared/load-error';
import { AssistantSheet } from './assistant-sheet';
import { PromptSheet } from './prompt-sheet';
import { SentSheet } from './sent-sheet';

/** Der Assistent: einrichten, Kosten im Blick behalten, nachlesen und wieder trennen. */
@Component({
  selector: 'app-assistant-card',
  imports: [MatButtonModule, MatFormFieldModule, MatSelectModule, LoadError],
  templateUrl: './assistant-card.html',
  styles: `
    .card {
      margin-top: 24px;
    }
  `,
})
export class AssistantCard {
  readonly books = inject(Books);
  private readonly api = inject(Api);
  private readonly toast = inject(UiToast);
  private readonly sheet = inject(UiSheet);
  private readonly confirm = inject(UiConfirm);

  /** Wer im Gespräch auf „Limit ändern“ tippt, soll die Karte nicht erst suchen. */
  private readonly wanted = inject(Router).url.endsWith('#assistent');
  private readonly card = viewChild<ElementRef<HTMLElement>>('card');

  readonly setup = this.books.assistant.value;
  readonly pending = signal(false);
  readonly dollars = dollars;
  readonly limits = computed(() => {
    const setup = this.setup();
    const now = setup?.state === 'on' ? [setup.dollarsPerDay] : [];
    return [...new Set([1, 2, 5, 10, 20, ...now])].sort((a, b) => a - b);
  });

  constructor() {
    afterRenderEffect(() => {
      if (this.wanted) scrollToView(this.card()?.nativeElement, 'center');
    });
  }

  begin(): void {
    this.sheet.open(AssistantSheet, null);
  }

  editBusiness(): void {
    this.sheet.open(BusinessSheet, null, { width: '640px' });
  }

  editPrompt(): void {
    this.sheet.open(PromptSheet, null, { width: '760px' });
  }

  showSent(): void {
    this.sheet.open(SentSheet, null, { width: '640px' });
  }

  limit(dollarsPerDay: number): Promise<void> {
    return this.send(this.api.limitAssistant({ dollarsPerDay }));
  }

  async disconnect(): Promise<void> {
    const setup = this.setup();
    const gone =
      setup?.state === 'on' && !setup.local
        ? `Der Belegritter vergisst den Schlüssel auf diesem Rechner, und an ${setup.company} geht nichts mehr.`
        : 'Der Assistent denkt dann nicht mehr mit.';
    const sure = await this.confirm.confirm({
      title: 'Assistenten trennen?',
      message: `${gone} Du kannst ihn jederzeit neu einrichten.`,
      confirmText: 'Assistenten trennen',
      type: 'warning',
    });
    if (sure) await this.send(this.api.disconnectAssistant());
  }

  private async send(request: Observable<AssistantSetup>): Promise<void> {
    if (this.pending()) return;
    this.pending.set(true);
    try {
      await firstValueFrom(request);
    } catch (error) {
      this.toast.error(errorMessage(error));
    } finally {
      this.pending.set(false);
      this.books.assistant.reload();
    }
  }
}
