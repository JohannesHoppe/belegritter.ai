import { Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { firstValueFrom } from 'rxjs';
import type { BusinessInfo } from '@protocol';
import { Api, errorMessage } from '../../data/api';

/** Was macht der Nutzer? Mehrere Betriebsarten gehen, und eigene Worte auch. Beides bekommt der Assistent mit auf den Weg. */
@Component({
  selector: 'app-business-choice',
  imports: [MatFormFieldModule, MatInputModule],
  templateUrl: './business-choice.html',
  styleUrl: '../../ui/tiles.scss',
})
export class BusinessChoice {
  private readonly api = inject(Api);

  readonly info = input<BusinessInfo>();
  readonly done = output<BusinessInfo>();
  readonly trades = linkedSignal<string[]>(() => this.info()?.trades ?? []);
  readonly text = linkedSignal(() => this.info()?.text ?? '');
  readonly told = computed(() => this.trades().length > 0 || this.text().trim() !== '');
  readonly pending = signal(false);
  readonly error = signal('');

  toggle(id: string): void {
    this.trades.update((now) => (now.includes(id) ? now.filter((t) => t !== id) : [...now, id]));
  }

  async submit(event: Event): Promise<void> {
    event.preventDefault();
    if (this.pending() || !this.info()) return;
    this.pending.set(true);
    this.error.set('');
    try {
      const business = { trades: this.trades(), text: this.text().trim() };
      this.done.emit(await firstValueFrom(this.api.saveBusiness(business)));
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.pending.set(false);
    }
  }
}
