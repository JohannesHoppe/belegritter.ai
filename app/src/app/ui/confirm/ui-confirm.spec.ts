import { afterEach, describe, expect, it } from 'vitest';
import { focusReturnTarget } from './ui-confirm';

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
