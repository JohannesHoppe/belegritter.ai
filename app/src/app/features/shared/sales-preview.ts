import { Component, input } from '@angular/core';
import type { SalesPreview } from '@protocol';
import { day, euro } from '../../shared/format';

/** Was in einer Rechnung oder einem Angebot stünde: Kunde, Positionen, Steuer und Summe. */
@Component({
  selector: 'app-sales-preview',
  templateUrl: './sales-preview.html',
  styleUrl: './sales-preview.scss',
})
export class SalesPreviewView {
  readonly preview = input.required<SalesPreview>();
  readonly euro = euro;
  readonly day = day;

  amount(quantity: number): string {
    return quantity.toLocaleString('de-DE');
  }

  basis({ prices }: SalesPreview): string {
    return prices === 'net' ? 'netto' : prices === 'gross' ? 'brutto' : '';
  }
}
