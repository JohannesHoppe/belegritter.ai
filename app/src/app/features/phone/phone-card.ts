import {
  Component,
  ElementRef,
  type OnDestroy,
  afterRenderEffect,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { firstValueFrom } from 'rxjs';
import type { PhoneRow, PhoneSetup } from '@protocol';
import { Api, errorMessage } from '../../data/api';
import { Books } from '../../data/books';
import { day } from '../../shared/format';
import { scrollToView } from '../../shared/scroll';
import { UiConfirm } from '../../ui/confirm/ui-confirm';
import { UiToast } from '../../ui/toast/ui-toast';

/** Der Zugang vom Handy: koppeln, sehen, wer dabei ist, und wieder entfernen. Nur am Rechner. */
@Component({
  selector: 'app-phone-card',
  imports: [MatButtonModule, MatIconModule],
  templateUrl: './phone-card.html',
  styleUrl: './phone-card.scss',
})
export class PhoneCard implements OnDestroy {
  private readonly books = inject(Books);
  private readonly api = inject(Api);
  private readonly toast = inject(UiToast);
  private readonly confirm = inject(UiConfirm);

  readonly day = day;
  readonly pending = signal(false);
  readonly setup = computed(() => {
    const setup = this.books.phones.value();
    return setup && setup.state !== 'unavailable' ? setup : undefined;
  });
  private readonly shown = signal<{ rows: string[]; phones: number } | undefined>(undefined);
  /** Das Handy, das auf ein Ja wartet, und die Zahl, die es ebenfalls zeigt. */
  readonly asking = computed(() => {
    const asking = this.setup()?.asking;
    return asking && { ...asking, shown: asking.number.replace(/^(...)/, '$1 ') };
  });
  /** Der QR-Code verschwindet, sobald ihn ein Handy benutzt hat. Er gilt nur einmal. */
  readonly code = computed(() => {
    const shown = this.shown();
    if (!shown || this.asking() || (this.setup()?.phones.length ?? 0) > shown.phones)
      return undefined;
    const size = shown.rows.length + 8;
    const path = shown.rows
      .flatMap((row, y) =>
        [...row.matchAll(/1+/g)].map(
          ({ 0: run, index }) => `M${index + 4} ${y + 4}h${run.length}v1h-${run.length}z`,
        ),
      )
      .join('');
    return { box: `0 0 ${size} ${size}`, path };
  });

  /** Der QR-Code oder die Zahl. Die Karte steht unten auf der Seite, ohne Rollen erschiene beides außerhalb des Fensters. */
  private readonly step = viewChild<ElementRef<HTMLElement>>('step');

  constructor() {
    afterRenderEffect(() => scrollToView(this.step()?.nativeElement, 'center'));
  }

  async pair(): Promise<void> {
    const setup = await this.send(() => firstValueFrom(this.api.pairPhone()));
    if (setup && 'code' in setup && setup.code)
      this.shown.set({ rows: setup.code.rows, phones: setup.phones.length });
  }

  /** Wer die Seite verlässt, vergleicht nicht mehr. */
  ngOnDestroy(): void {
    if (this.code() || this.asking()) this.api.cancelPhone().subscribe({ error: () => undefined });
  }

  /** `number` ist die Zahl, die der Nutzer gerade sieht. */
  async accept(number: string): Promise<void> {
    this.shown.set(undefined);
    await this.send(() => firstValueFrom(this.api.confirmPhone(number)));
  }

  async cancel(): Promise<void> {
    this.shown.set(undefined);
    await this.send(() => firstValueFrom(this.api.cancelPhone()));
  }

  async remove(phone: PhoneRow): Promise<void> {
    const sure = await this.confirm.confirm({
      title: `${phone.name} entfernen?`,
      message:
        'Dieses Handy kommt dann nicht mehr an deine Buchhaltung. Du kannst es jederzeit neu koppeln.',
      confirmText: 'Handy entfernen',
      type: 'warning',
    });
    if (!sure) return;
    this.shown.set(undefined);
    await this.send(() => firstValueFrom(this.api.removePhone(phone.id)));
  }

  private async send(request: () => Promise<PhoneSetup>): Promise<PhoneSetup | undefined> {
    if (this.pending()) return undefined;
    this.pending.set(true);
    try {
      return await request();
    } catch (error) {
      this.toast.error(errorMessage(error));
      return undefined;
    } finally {
      this.pending.set(false);
      this.books.phones.reload();
    }
  }
}
