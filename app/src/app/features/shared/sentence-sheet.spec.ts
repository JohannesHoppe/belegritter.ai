import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { connect, find, get, settle } from '../../testing';
import { UI_SHEET_DATA, UiSheetRef } from '../../ui/sheet/ui-sheet';
import { SentenceSheet, type SentenceTopic } from './sentence-sheet';

const TOPIC: SentenceTopic = {
  title: 'Neue Regel',
  intro: 'Schreib sie auf.',
  label: 'Deine Regel',
  placeholder: '',
  ask: (text) => `Neue Regel: ${text}`,
};

async function open(topic: Partial<SentenceTopic> = {}) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: UiSheetRef, useValue: { close } },
      { provide: UI_SHEET_DATA, useValue: { ...TOPIC, ...topic } },
    ],
  });
  const { http } = connect('work');
  const go = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const fixture = TestBed.createComponent(SentenceSheet);
  document.body.append(fixture.nativeElement);
  await fixture.whenStable();
  return { http, close, go, fixture };
}

describe('Ein Satz fürs Gespräch', () => {
  it('schickt den Satz ab und führt dorthin, wo die Antwort steht', async () => {
    const { http, close, go, fixture } = await open();
    fixture.componentInstance.text.setValue(' Turmfunk ist Telekommunikation ');
    get('sentence-send').click();
    const request = http.expectOne({ method: 'POST', url: '/api/chat' });
    expect(request.request.body).toEqual({ text: 'Neue Regel: Turmfunk ist Telekommunikation' });
    request.flush(null);
    await settle(fixture);
    expect(close).toHaveBeenCalledWith();
    expect(go).toHaveBeenCalledWith('/');
  });

  it('bleibt bei einem Fehler mit dem Satz stehen', async () => {
    const { http, close, fixture } = await open({ text: 'Turmfunk ist Porto' });
    get('sentence-send').click();
    http
      .expectOne('/api/chat')
      .flush({ code: 'x', message: 'Nein.' }, { status: 409, statusText: '' });
    await settle(fixture);
    expect(get('sentence-error').textContent).toContain('Nein.');
    expect(fixture.componentInstance.text.value).toBe('Turmfunk ist Porto');
    expect(close).not.toHaveBeenCalled();
  });

  it('schickt ein einzelnes kurzes Wort nicht ab', async () => {
    const { http, fixture } = await open({ text: 'Bahn' });
    get('sentence-send').click();
    await settle(fixture);
    http.expectNone('/api/chat');
  });

  it('löschen kann nur, wer etwas Vorhandenes ändert', async () => {
    await open();
    expect(find('sentence-remove')).toBeNull();
    TestBed.resetTestingModule();
    document.body.replaceChildren();
    const { close } = await open({ remove: 'Regel löschen' });
    get('sentence-remove').click();
    expect(close).toHaveBeenCalledWith('remove');
  });
});
