import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Api, errorMessage } from './api';
import { Books } from './books';
import { fitting } from './photo';

/** Was als Beleg geht. Mit den Bildtypen bietet das Handy auch die Kamera an. */
export const receiptFiles = '.pdf,.jpg,.jpeg,.png,.xml,image/jpeg,image/png';

/** Legt ausgewählte Dateien in den Belegordner. */
@Injectable({ providedIn: 'root' })
export class InboxFiles {
  private readonly api = inject(Api);
  private readonly books = inject(Books);

  /** Eine Datei nach der anderen; eine abgelehnte hält die übrigen nicht auf. */
  async add(picker: HTMLInputElement): Promise<{ added: number; problems: string[] }> {
    const files = [...(picker.files ?? [])];
    // Sonst löst dieselbe Auswahl beim nächsten Mal nichts aus.
    picker.value = '';
    const problems: string[] = [];
    for (const file of files) {
      try {
        await firstValueFrom(this.api.addToInbox(await fitting(file)));
      } catch (error) {
        const problem = errorMessage(error);
        problems.push(problem.includes(file.name) ? problem : `${file.name}: ${problem}`);
      }
    }
    this.books.inbox.reload();
    return { added: files.length - problems.length, problems };
  }
}
