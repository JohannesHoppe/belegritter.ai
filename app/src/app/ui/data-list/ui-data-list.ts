import {
  Component,
  TrackByFunction,
  booleanAttribute,
  computed,
  contentChild,
  contentChildren,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  DestroyRef,
  signal,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatTableModule } from '@angular/material/table';
import { MatListModule } from '@angular/material/list';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorIntl, MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { plural } from '../../shared/plural';
import { UiEmptyState } from '../empty-state/ui-empty-state';
import { UiFilterBar } from '../filter-bar/ui-filter-bar';
import { GermanPaginator } from './german-paginator';
import { UiCol, UiRowActions } from './ui-col';

/**
 * Woraus die Suche den durchsuchbaren Text einer Zeile nimmt: die Namen der Felder des Eintrags
 * oder eine Funktion, die den Text selbst zusammensetzt (für zusammengesetzte Angaben wie eine
 * Aufteilung).
 */
export type UiSearchFields<T> = readonly string[] | ((item: T) => string);

/**
 * Text eines Feldwerts für die Suche. Ein verschachteltes Objekt trägt nichts bei, damit die Suche
 * nicht auf „[object Object]" trifft; ein Array steuert seine Einträge bei.
 */
function fieldText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) return value.map(fieldText).join(' ');
  if (typeof value === 'object') return '';
  return String(value);
}

/**
 * Dativ-Plural eines deutschen Substantivs für „3 von 70 Belegen“: die Mehrzahl bekommt ein „n",
 * außer sie endet schon auf „n" (Regeln) oder auf „s" (Konten).
 */
function dativePlural(word: string): string {
  return /[ns]$/.test(word) ? word : `${word}n`;
}

/** Ab dieser eigenen Breite in Pixeln steht die Liste als Tabelle. */
const COMPACT_BELOW = 720;
/** So viele Einträge stehen auf einer Seite. Darüber blättert die Liste. */
export const PAGE_SIZE = 50;

/**
 * Die Daten-Liste des Kits: mit genug Platz eine Tabelle, sonst eine Liste mit einer Zeile pro
 * Eintrag (Titel, Untertitel, Meta). Spalten kommen als `ng-template[uiCol]`, Zeilen-Aktionen als
 * `ng-template[uiRowActions]`.
 *
 * Bedienbar ist eine Zeile nur, wenn sie etwas tut: `rowClickable` meldet den Tipp über `rowClick`.
 * Ohne das ist sie reine Anzeige, ohne Knopf und ohne Weiter-Pfeil.
 *
 * `searchable` setzt ein Suchfeld darüber, das die Einträge an Ort und Stelle filtert
 * (`searchFields` sagt worüber), `showCount` die Anzahl darunter. Beides gilt für alle Einträge, auch
 * wenn die Liste blättert.
 */
@Component({
  selector: 'ui-data-list',
  imports: [
    NgTemplateOutlet,
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatTableModule,
    MatListModule,
    MatIconModule,
    MatPaginatorModule,
    MatProgressBarModule,
    UiEmptyState,
    UiFilterBar,
  ],
  providers: [{ provide: MatPaginatorIntl, useClass: GermanPaginator }],
  templateUrl: './ui-data-list.html',
  styleUrl: './ui-data-list.scss',
})
export class UiDataList<T> {
  readonly items = input.required<readonly T[]>();
  /** Identität eines Eintrags fürs Tracking (Standard: das Objekt selbst). */
  readonly track = input<(item: T) => unknown>((item: T) => item);
  /**
   * Setzen, wenn die Seite den Tipp auf eine Zeile über `rowClick` auswertet (z. B. ein Sheet
   * öffnet). Nur damit wird eine Zeile zum Bedienelement.
   */
  readonly rowClickable = input(false, { transform: booleanAttribute });
  readonly loading = input(false, { transform: booleanAttribute });
  /**
   * Das Laden ist gescheitert: Ohne Einträge zeigt die Liste dann keinen Leerzustand, denn „noch
   * nichts hier“ wäre falsch. Den Fehler sagt das Banner der Seite.
   */
  readonly failed = input(false, { transform: booleanAttribute });
  readonly emptyTitle = input<string>('Noch nichts hier');
  readonly emptyHint = input<string>('');
  readonly emptyIcon = input<string>('list');
  /** Illustration im Leerzustand statt des Icons; „nichts gefunden“ behält das Such-Icon. */
  readonly emptyImage = input<string>('');
  readonly label = input<string>('');
  /** Suchfeld über der Liste; filtert die übergebenen Einträge im Browser. */
  readonly searchable = input(false, { transform: booleanAttribute });
  /** Beschriftung des Suchfelds, z. B. „In Belegen suchen“. */
  readonly searchLabel = input<string>('Suchen');
  /** Felder oder Funktion, aus denen die Suche den Text einer Zeile nimmt. */
  readonly searchFields = input<UiSearchFields<T>>([]);
  /** Anzahl-Zeile unter dem Suchfeld. */
  readonly showCount = input(false, { transform: booleanAttribute });
  /** Mehrzahl der gezählten Sache, z. B. „Belege“. */
  readonly countLabel = input<string>('Einträge');
  /** Einzahl der gezählten Sache, z. B. „Beleg“; leer = die Mehrzahl steht auch für die Einzahl. */
  readonly countLabelSingular = input<string>('');
  readonly rowClick = output<T>();

  /**
   * Schmale Liste statt Tabelle. Entscheidend ist der eigene Platz, nicht das Fenster: Navigation
   * und Live-Spalte bestimmen, wie viel davon hier ankommt.
   */
  readonly compact = signal(true);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) this.compact.set(entry.contentRect.width < COMPACT_BELOW);
    });
    observer.observe(this.host);
    inject(DestroyRef).onDestroy(() => observer.disconnect());
  }

  readonly cols = contentChildren(UiCol, { descendants: true });
  readonly rowActions = contentChild(UiRowActions, { descendants: true });

  readonly search = new FormControl<string>('', { nonNullable: true });
  private readonly term = toSignal(this.search.valueChanges, { initialValue: '' });
  /** Die eingegebenen Suchwörter, klein geschrieben; leer, solange nichts gesucht wird. */
  private readonly terms = computed(() => {
    if (!this.searchable()) return [];
    const trimmed = this.term().trim();
    return trimmed ? trimmed.toLocaleLowerCase('de-DE').split(/\s+/) : [];
  });
  readonly searching = computed(() => this.terms().length > 0);

  /** Die Einträge, die die Liste zeigt: alle, oder die, auf die jedes Suchwort passt. */
  readonly visibleItems = computed(() => {
    const terms = this.terms();
    if (terms.length === 0) return this.items();
    return this.items().filter((item) => {
      const text = this.searchTextOf(item).toLocaleLowerCase('de-DE');
      return terms.every((term) => text.includes(term));
    });
  });

  readonly pageSize = PAGE_SIZE;
  /**
   * Die gewünschte Seite. Kommt nur ein Eintrag dazu, bleibt der Nutzer, wo er ist. Eine neue Suche
   * oder ganz andere Einträge beginnen vorn.
   */
  private readonly wanted = linkedSignal<{ items: readonly T[]; terms: string }, number>({
    source: () => ({ items: this.items(), terms: this.terms().join(' ') }),
    computation: (now, before) => {
      if (!before || before.value === 0 || before.source.terms !== now.terms) return 0;
      const known = new Set(before.source.items.map((item) => this.track()(item)));
      return now.items.some((item) => known.has(this.track()(item))) ? before.value : 0;
    },
  });
  /** Die gezeigte Seite, gezählt ab 0. Schrumpft die Liste, ist es höchstens die letzte. */
  readonly page = computed(() =>
    Math.min(this.wanted(), Math.max(0, Math.ceil(this.visibleItems().length / PAGE_SIZE) - 1)),
  );
  readonly pageItems = computed(() =>
    this.visibleItems().slice(this.page() * PAGE_SIZE, (this.page() + 1) * PAGE_SIZE),
  );

  /** Blättert und zeigt den Anfang der Seite, denn der Knopf steht unter der Liste. */
  turnTo({ pageIndex }: PageEvent): void {
    this.wanted.set(pageIndex);
    this.host.scrollIntoView?.({ block: 'start' });
  }

  /**
   * Suchfeld und Anzahl stehen an einer Liste, die Einträge hat oder gerade lädt: so springt der
   * Aufbau beim Ankommen der Daten nicht, und an einer noch nie gefüllten Liste steht nur der
   * Leerzustand.
   */
  readonly showToolbar = computed(
    () => (this.searchable() || this.showCount()) && (this.items().length > 0 || this.loading()),
  );

  readonly countText = computed(() => {
    if (this.loading()) return 'Lädt …';
    const singular = this.countLabelSingular() || this.countLabel();
    const shown = this.visibleItems().length;
    const total = this.items().length;
    if (!this.searching()) return plural(shown, singular, this.countLabel());
    const word = total === 1 ? singular : dativePlural(this.countLabel());
    return `${shown} von ${total} ${word}`;
  });

  /** Hinweis des Leerzustands, wenn die Suche nichts trifft: er nennt den gesuchten Text. */
  readonly noMatchHint = computed(() => `Kein Eintrag passt zu „${this.term().trim()}“.`);

  readonly columnKeys = computed(() => {
    const keys = this.cols().map((c) => c.key());
    return this.rowActions() ? [...keys, '__actions'] : keys;
  });
  readonly primaryCol = computed(
    () => this.cols().find((c) => c.role() === 'primary') ?? this.cols()[0] ?? null,
  );
  readonly secondaryCols = computed(() => this.cols().filter((c) => c.role() === 'secondary'));
  readonly metaCols = computed(() => this.cols().filter((c) => c.role() === 'meta'));

  /** Zeilen-Aktionen, soweit sie am Telefon sichtbar sind. */
  readonly phoneActions = computed(() => {
    const ra = this.rowActions();
    return ra && ra.phone() ? ra : null;
  });
  /** Der Weiter-Pfeil steht nur an bedienbaren Zeilen ohne sichtbare Zeilen-Aktion. */
  readonly showChevron = computed(() => this.rowClickable() && !this.phoneActions());
  /**
   * Hat die Telefon-Zeile überhaupt eine rechte Seite? Ein leerer Meta-Slot kostet Material sonst
   * Platz, und der Name der Zeile wird gekürzt, obwohl rechts nichts steht.
   */
  readonly hasMeta = computed(
    () => this.metaCols().length > 0 || this.showChevron() || !!this.phoneActions(),
  );

  readonly trackFn: TrackByFunction<T> = (_index, item) => this.track()(item);

  /** Meldet den Tipp auf eine Zeile, solange die Zeile bedienbar ist. */
  onRow(item: T): void {
    if (!this.rowClickable()) return;
    this.rowClick.emit(item);
  }

  /**
   * Enter und Leertaste auf einer fokussierten Zeile wirken wie ein Klick. Tasten auf einem Knopf in der Zeile bleiben bei dem Knopf.
   */
  activateRow(event: Event): void {
    if (!this.rowClickable() || event.target !== event.currentTarget) return;
    if (!(event.currentTarget instanceof HTMLElement)) return;
    event.preventDefault();
    event.currentTarget.click();
  }

  /** Leert das Suchfeld, die Liste zeigt danach wieder alle Einträge. */
  resetSearch(): void {
    this.search.setValue('');
  }

  private searchTextOf(item: T): string {
    const fields = this.searchFields();
    if (typeof fields === 'function') return fields(item);
    const record = item as unknown as Record<string, unknown>;
    return fields.map((field) => fieldText(record[field])).join(' ');
  }
}
