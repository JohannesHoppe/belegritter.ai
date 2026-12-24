import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import type { RuleDraft, RuleRow } from '@protocol';
import { connect, find, get } from '../../testing';
import { UI_SHEET_DATA, UiSheetRef } from '../../ui/sheet/ui-sheet';
import { UiToast } from '../../ui/toast/ui-toast';
import { RuleSheet } from './rule-sheet';

const SENTENCE = 'Turmfunk ist immer Telekommunikation';
const DRAFT: RuleDraft = {
  draft: 'e1',
  text: SENTENCE,
  meaning: 'Belege von „Turmfunk“ buche ich auf Telekommunikation.',
};

async function translate(answer: RuleDraft, changing: RuleRow | null = null) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: UiSheetRef, useValue: { close } },
      { provide: UI_SHEET_DATA, useValue: changing },
    ],
  });
  const { http } = connect('work');
  const fixture = TestBed.createComponent(RuleSheet);
  document.body.append(fixture.nativeElement);
  fixture.componentInstance.text.setValue(` ${SENTENCE} `);
  await fixture.whenStable();
  get('rule-translate').click();
  const request = http.expectOne('/api/rules/draft');
  expect(request.request.body).toEqual({ text: SENTENCE });
  request.flush(answer);
  await fixture.whenStable();
  return { http, close, fixture };
}

describe('Neue Regel', () => {
  it('speichert erst nach dem Ja zu dem, was verstanden wurde', async () => {
    const { http, close } = await translate(DRAFT);
    expect(get('rule-meaning').textContent).toContain(DRAFT.meaning);
    http.expectNone('/api/rules');

    get('rule-save').click();
    const request = http.expectOne({ method: 'POST', url: '/api/rules' });
    expect(request.request.body).toEqual({ draft: 'e1' });
    request.flush({ id: 9, text: DRAFT.text, meaning: DRAFT.meaning });
    expect(close).toHaveBeenCalled();
  });

  it('eine geänderte Regel tritt an die Stelle der alten', async () => {
    const old = { id: 4, text: 'Turmfunk ist Porto', meaning: '', autonomous: false };
    const { http, close } = await translate(DRAFT, old);
    get('rule-save').click();
    const request = http.expectOne({ method: 'POST', url: '/api/rules' });
    expect(request.request.body).toEqual({ draft: 'e1', replaces: 4 });
    request.flush({ ...old, text: DRAFT.text, meaning: DRAFT.meaning });
    expect(close).toHaveBeenCalledWith('saved');
  });

  it('gibt es die Regel schon, lässt sich nichts speichern', async () => {
    await translate({ ...DRAFT, sameAs: 1 });
    expect(find('rule-duplicate')).not.toBeNull();
    expect(find('rule-save')).toBeNull();
  });

  it('gespeichert wird auch, wenn man das Blatt dabei schließt, und ein Fehler bleibt nicht stumm', async () => {
    const { http, close, fixture } = await translate(DRAFT);
    const failed = vi.spyOn(TestBed.inject(UiToast), 'error');
    get('rule-save').click();
    const request = http.expectOne({ method: 'POST', url: '/api/rules' });
    fixture.destroy();
    expect(request.cancelled).toBe(false);
    request.flush({ code: 'x', message: 'Nein.' }, { status: 409, statusText: '' });
    expect(failed).toHaveBeenCalledWith('Nein.');
    expect(close).not.toHaveBeenCalled();
  });

  it('ein einzelnes kurzes Wort ist noch keine Regel', async () => {
    const { fixture } = await translate(DRAFT);
    fixture.componentInstance.text.setValue('Bahn');
    expect(fixture.componentInstance.text.valid).toBe(false);
  });
});
