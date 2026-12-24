import { Component, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { Connection } from '../../data/connection';
import { UiPage } from '../../ui/page/ui-page';

/** Vor allem anderen: Belegritter mit Lexware verbinden. Steht ohne Navigation da, weil es noch nichts zu zeigen gibt. */
@Component({
  selector: 'app-setup',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressBarModule,
    UiPage,
  ],
  templateUrl: './setup.html',
  styleUrl: './setup.scss',
})
export class SetupPage {
  readonly connection = inject(Connection);
  /** Nach einem gescheiterten Versuch genügt oft ein neuer; einen anderen Schlüssel gibt es nur auf Wunsch. */
  readonly otherKey = signal(false);
  readonly key = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/^\s*[\x21-\x7e]{10,500}\s*$/)],
  });

  submit(event: Event): void {
    event.preventDefault();
    this.key.markAsTouched();
    if (this.key.invalid || this.connection.pending()) return;
    void this.connection.open(this.key.value.trim());
  }
}
