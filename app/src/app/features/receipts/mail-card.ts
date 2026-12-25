import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { firstValueFrom, type Observable } from 'rxjs';
import type { MailSetup } from '@protocol';
import { Api, errorMessage } from '../../data/api';
import { Books } from '../../data/books';
import { UiToast } from '../../ui/toast/ui-toast';
import { JobButton } from '../shared/job-button';
import { LoadError } from '../shared/load-error';

/** Das Postfach, in dem Belegritter nach fehlenden Belegen sucht. */
@Component({
  selector: 'app-mail-card',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    JobButton,
    LoadError,
  ],
  templateUrl: './mail-card.html',
  styleUrl: './mail-card.scss',
})
export class MailCard {
  readonly books = inject(Books);
  private readonly api = inject(Api);
  private readonly toast = inject(UiToast);

  /** Im Übungsbetrieb gibt es kein Postfach. */
  readonly mail = computed(() =>
    this.books.stage() === 'practice' ? null : this.books.mail.value(),
  );
  /** Die Felder braucht es nur einmal, deshalb stehen sie erst auf Wunsch da. */
  readonly asking = signal(false);
  readonly pending = signal(false);
  readonly form = new FormGroup({
    clientId: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.pattern(/^\s*[\w.-]+\.apps\.googleusercontent\.com\s*$/),
      ],
    }),
    clientSecret: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/^\s*[\x21-\x7e]{1,200}\s*$/)],
    }),
  });

  async connect(event: Event): Promise<void> {
    event.preventDefault();
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const { clientId, clientSecret } = this.form.getRawValue();
    const access = { clientId: clientId.trim(), clientSecret: clientSecret.trim() };
    if (!(await this.send(this.api.connectMail(access)))) return;
    this.asking.set(false);
    this.form.reset();
  }

  disconnect(): Promise<boolean> {
    return this.send(this.api.disconnectMail());
  }

  private async send(request: Observable<MailSetup>): Promise<boolean> {
    if (this.pending()) return false;
    this.pending.set(true);
    try {
      await firstValueFrom(request);
      return true;
    } catch (error) {
      this.toast.error(errorMessage(error));
      return false;
    } finally {
      this.pending.set(false);
      this.books.mail.reload();
    }
  }
}
