import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, expect, it } from 'vitest';
import { provideUiIcons } from '../icons';
import { UiCol } from './ui-col';
import { UiDataList } from './ui-data-list';

interface Row {
  id: number;
  name: string;
}
const rows = (count: number, from = 0): Row[] =>
  Array.from({ length: count }, (_, i) => ({ id: from + i, name: `Beleg ${from + i}` }));

@Component({
  imports: [UiDataList, UiCol],
  template: `
    <ui-data-list
      [items]="items()"
      [track]="id"
      searchable
      [searchFields]="['name']"
      showCount
      rowClickable
    >
      <ng-template uiCol="name" label="Name" role="primary" let-row>
        <span class="row">{{ $any(row).name }}</span>
      </ng-template>
    </ui-data-list>
  `,
})
class Host {
  readonly items = signal(rows(120));
  readonly id = (row: Row) => row.id;
}

function setUp() {
  const fixture = TestBed.createComponent(Host);
  const root = fixture.nativeElement as HTMLElement;
  const names = () => [...root.querySelectorAll('.row')].map((e) => e.textContent);
  const press = async (label: string) => {
    root.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)?.click();
    await fixture.whenStable();
  };
  return { fixture, root, names, press, items: fixture.componentInstance.items };
}

beforeEach(() => TestBed.configureTestingModule({ providers: [provideUiIcons()] }));

it('zeigt 50 Einträge je Seite und blättert auf Deutsch', async () => {
  const { fixture, root, names, press } = setUp();
  await fixture.whenStable();
  expect([names().length, names()[0]]).toEqual([50, 'Beleg 0']);
  expect(root.textContent).toContain('1 bis 50 von 120');
  await press('Nächste Seite');
  expect(names()[0]).toBe('Beleg 50');
  await press('Letzte Seite');
  expect(names()).toHaveLength(20);
  expect(root.textContent).toContain('101 bis 120 von 120');
});

it('sucht in allen Einträgen und beginnt dabei vorn', async () => {
  const { fixture, root, names, press } = setUp();
  await fixture.whenStable();
  await press('Letzte Seite');
  const field = root.querySelector('input');
  if (!field) throw new Error('Das Suchfeld fehlt.');
  field.value = 'Beleg 7';
  field.dispatchEvent(new Event('input'));
  await fixture.whenStable();
  expect(names()[0]).toBe('Beleg 7');
  expect(names()).toHaveLength(21);
  expect(root.querySelector('[data-testid=list-pages]')).toBeNull();
});

it('bleibt auf der Seite, wenn etwas dazukommt, und beginnt bei anderen Einträgen vorn', async () => {
  const { fixture, names, press, items } = setUp();
  await fixture.whenStable();
  await press('Letzte Seite');
  items.set(rows(121));
  await fixture.whenStable();
  expect(names()[0]).toBe('Beleg 100');
  items.set(rows(60));
  await fixture.whenStable();
  expect(names()[0], 'die letzte Seite, die es noch gibt').toBe('Beleg 50');
  items.set(rows(120, 1000));
  await fixture.whenStable();
  expect(names()[0]).toBe('Beleg 1000');
});

it('blättert mit links und rechts und geht mit hoch und runter von Zeile zu Zeile', async () => {
  const { fixture, root, names } = setUp();
  document.body.append(root);
  await fixture.whenStable();
  const key = async (name: string, target: Element | null = document.activeElement) => {
    const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
    target?.dispatchEvent(event);
    await fixture.whenStable();
    return event.defaultPrevented;
  };
  const focused = () => document.activeElement?.querySelector('.row')?.textContent;

  await key('ArrowRight', document.body);
  expect(names()[0]).toBe('Beleg 50');
  await key('ArrowRight', document.body);
  await key('ArrowRight', document.body);
  expect(names()[0], 'hinter der letzten Seite kommt nichts').toBe('Beleg 100');
  await key('ArrowLeft', document.body);
  expect(names()[0]).toBe('Beleg 50');
  expect(await key('ArrowDown', document.body), 'ohne Zeile im Fokus wird gescrollt').toBe(false);

  root.querySelector<HTMLElement>('button.dl-item')?.focus();
  await key('ArrowDown');
  expect(focused()).toBe('Beleg 51');
  await key('ArrowRight');
  expect(focused(), 'der Fokus geht mit auf die neue Seite').toBe('Beleg 100');

  const field = root.querySelector('input');
  if (!field) throw new Error('Das Suchfeld fehlt.');
  await key('ArrowLeft', field);
  expect(names()[0], 'im leeren Suchfeld').toBe('Beleg 50');
  field.value = 'Beleg';
  field.dispatchEvent(new Event('input'));
  await fixture.whenStable();
  await key('ArrowRight', field);
  expect(names()[0], 'im Text bewegt sich nur der Cursor').toBe('Beleg 0');
});

it('sagt Screenreadern in der Tabelle, dass sich eine Zeile öffnen lässt', async () => {
  // In der Liste auf dem Handy sind die Zeilen Knöpfe. Eine Tabellenzeile bleibt eine Zeile, deshalb muss es dabeistehen.
  const { fixture, root } = setUp();
  await fixture.whenStable();
  const list = fixture.debugElement.children[0]?.componentInstance as UiDataList<Row>;
  list.compact.set(false);
  await fixture.whenStable();
  expect(root.querySelector('tr.dl-row')?.getAttribute('aria-description')).toBe(
    'Mit Eingabe öffnen',
  );
});
