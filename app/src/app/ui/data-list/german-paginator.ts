import { Injectable } from '@angular/core';
import { MatPaginatorIntl } from '@angular/material/paginator';

const number = new Intl.NumberFormat('de-DE');

/** Die Beschriftung zum Blättern auf Deutsch. */
@Injectable()
export class GermanPaginator extends MatPaginatorIntl {
  override firstPageLabel = 'Erste Seite';
  override previousPageLabel = 'Vorige Seite';
  override nextPageLabel = 'Nächste Seite';
  override lastPageLabel = 'Letzte Seite';
  override getRangeLabel = (page: number, size: number, length: number): string =>
    `${number.format(page * size + 1)} bis ${number.format(Math.min((page + 1) * size, length))} von ${number.format(length)}`;
}
