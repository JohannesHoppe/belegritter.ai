import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { firstValueFrom, type Observable } from 'rxjs';
import type { PaypalPreview } from '@protocol';
import { Api, errorMessage } from '../../data/api';
import { Books } from '../../data/books';
import { Live } from '../../data/live';
import { day, euro } from '../../shared/format';
import { plural } from '../../shared/plural';
import { UiToast } from '../../ui/toast/ui-toast';

/** Der Bericht von PayPal für alle, die ihr PayPal-Konto in Lexware nicht verbunden haben. */
@Component({
  selector: 'app-paypal-card',
  imports: [MatButtonModule, MatFormFieldModule, MatSelectModule],
  templateUrl: './paypal-card.html',
  styles: `
    .card {
      margin-top: 24px;
    }

    .cluster {
      margin-block: 12px;
    }
  `,
})
export class PaypalCard {
  private readonly api = inject(Api);
  private readonly books = inject(Books);
  private readonly live = inject(Live);
  private readonly toast = inject(UiToast);
  readonly day = day;
  readonly euro = euro;
  readonly plural = plural;

  /** Im Übungsbetrieb gibt es kein Konto, in das der Bericht passt. */
  readonly shown = computed(() => ['read', 'work'].includes(this.books.stage() ?? ''));
  readonly blocked = computed(() => this.live.blockedFor(true));
  readonly preview = signal<PaypalPreview | undefined>(undefined);
  readonly account = signal<string | undefined>(undefined);
  readonly pending = signal(false);

  async read(picker: HTMLInputElement): Promise<void> {
    const file = picker.files?.[0];
    // Sonst löst dieselbe Auswahl beim nächsten Mal nichts aus.
    picker.value = '';
    if (!file) return;
    this.preview.set(undefined);
    const preview = await this.send(this.api.readPaypal(file));
    if (!preview) return;
    const named = preview.accounts.filter((a) => /paypal/i.test(a));
    this.account.set(named.length === 1 ? named[0] : undefined);
    this.preview.set(preview);
  }

  async import(draft: string): Promise<void> {
    const account = this.account();
    if (!account) return;
    const result = await this.send(this.api.importPaypal(draft, account));
    if (!result) return;
    this.preview.set(undefined);
    this.toast.success(
      `${plural(result.imported, 'Umsatz ist', 'Umsätze sind')} eingelesen.` +
        (result.known
          ? ` ${plural(result.known, 'weiterer stand', 'weitere standen')} schon in Lexware.`
          : ''),
    );
  }

  private async send<T>(request: Observable<T>): Promise<T | undefined> {
    if (this.pending()) return undefined;
    this.pending.set(true);
    try {
      return await firstValueFrom(request);
    } catch (error) {
      this.toast.error(errorMessage(error));
      return undefined;
    } finally {
      this.pending.set(false);
    }
  }
}
