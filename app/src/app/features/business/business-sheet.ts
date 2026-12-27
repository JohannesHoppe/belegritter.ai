import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { firstValueFrom } from 'rxjs';
import type { BusinessInfo } from '@protocol';
import { Api, errorMessage } from '../../data/api';
import { Books } from '../../data/books';
import { UiSheetRef } from '../../ui/sheet/ui-sheet';
import { UiSheetFrame } from '../../ui/sheet/ui-sheet-frame';
import { UiToast } from '../../ui/toast/ui-toast';
import { BusinessChoice } from './business-choice';

/** Die Angaben zum Geschäft später ändern. */
@Component({
  selector: 'app-business-sheet',
  imports: [MatButtonModule, MatProgressBarModule, BusinessChoice, UiSheetFrame],
  templateUrl: './business-sheet.html',
})
export class BusinessSheet {
  private readonly api = inject(Api);
  private readonly books = inject(Books);
  private readonly toast = inject(UiToast);
  private readonly ref = inject<UiSheetRef<BusinessSheet>>(UiSheetRef);
  readonly info = signal<BusinessInfo | undefined>(undefined);
  readonly error = signal('');

  constructor() {
    void this.load();
  }

  close(): void {
    this.ref.close();
  }

  done(): void {
    // Vom Geschäft hängt ab, welche KI der Belegritter empfiehlt.
    this.books.assistant.reload();
    this.toast.success('Das gilt ab deiner nächsten Nachricht.');
    this.close();
  }

  private async load(): Promise<void> {
    try {
      this.info.set(await firstValueFrom(this.api.business()));
    } catch (error) {
      this.error.set(errorMessage(error));
    }
  }
}
