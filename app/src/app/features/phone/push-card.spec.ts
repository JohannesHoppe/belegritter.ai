import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { Push } from '../../phone/push';
import { PushCard } from './push-card';

function setUp(state: 'none' | 'home' | 'off' | 'on' | 'denied') {
  const push = {
    state: signal(state),
    load: () => Promise.resolve(),
    turnOn: vi.fn(() => Promise.resolve(push.state.set('on'))),
    turnOff: vi.fn(() => Promise.resolve(push.state.set('off'))),
  };
  TestBed.configureTestingModule({ providers: [{ provide: Push, useValue: push }] });
  const fixture = TestBed.createComponent(PushCard);
  fixture.detectChanges();
  const element = fixture.nativeElement as HTMLElement;
  return { push, fixture, element, buttons: () => [...element.querySelectorAll('button')] };
}

describe('Benachrichtigungen am Handy', () => {
  it('schaltet mit einem Tippen ein und wieder aus', async () => {
    const { push, fixture, element, buttons } = setUp('off');
    expect(element.textContent).toContain('(Push-Notification)');
    expect(push.turnOn).not.toHaveBeenCalled();
    buttons()[0]?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(buttons().map((b) => b.textContent.trim())).toEqual(['Ausschalten']);
    buttons()[0]?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(push.turnOff).toHaveBeenCalledOnce();
    expect(buttons().map((b) => b.textContent.trim())).toEqual(['Ja, bitte']);
  });

  it('erklärt den Startbildschirm, zeigt aber keinen Knopf, der nichts bewirkt', () => {
    const { element, buttons } = setUp('home');
    expect(element.textContent).toContain('Zum Home-Bildschirm');
    expect(buttons()).toHaveLength(0);
  });

  it('fehlt ganz, wo es nicht geht', () => {
    expect(setUp('none').element.querySelector('section')).toBeNull();
  });
});
