import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { afterEach, describe, expect, it } from 'vitest';
import { get } from '../../testing';
import { provideUiIcons } from '../icons';
import { UiConfirm, focusReturnTarget } from './ui-confirm';

describe('Nachfrage', () => {
  async function ask(answer: () => void): Promise<boolean> {
    TestBed.configureTestingModule({ providers: [provideUiIcons()] });
    const asked = TestBed.inject(UiConfirm).confirm({ title: 'Löschen?', message: 'Wirklich?' });
    await new Promise((resolve) => setTimeout(resolve));
    answer();
    return asked;
  }

  it('nur der Knopf zum Bestätigen ist ein Ja', async () => {
    expect(await ask(() => get('confirm-ok').click())).toBe(true);
  });

  it.each([
    ['Abbrechen', () => get('confirm-cancel').click()],
    ['Schließen ohne Antwort', () => TestBed.inject(MatDialog).closeAll()],
    [
      'Escape',
      () => {
        const key = new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true });
        get('confirm-ok').dispatchEvent(key);
      },
    ],
  ])('%s ist ein Nein', async (_name, answer) => {
    expect(await ask(answer)).toBe(false);
  });
});

describe('focusReturnTarget', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('aus einem Menü: der Knopf, der das Menü geöffnet hat', () => {
    document.body.innerHTML = `
      <button id="trigger" aria-controls="menu-1">⋯</button>
      <div role="menu" id="menu-1"><button id="item">Entfernen</button></div>`;
    document.getElementById('item')?.focus();
    expect(focusReturnTarget(document)?.id).toBe('trigger');
  });

  it('sonst das fokussierte Element, ohne Fokus nichts', () => {
    document.body.innerHTML = '<button id="b">Löschen</button>';
    expect(focusReturnTarget(document)).toBeNull();
    document.getElementById('b')?.focus();
    expect(focusReturnTarget(document)?.id).toBe('b');
  });
});
