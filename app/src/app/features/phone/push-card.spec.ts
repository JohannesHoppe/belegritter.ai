import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { PhoneLink } from '../../phone/phone-link';
import { Push } from '../../phone/push';
import { PushCard } from './push-card';

function setUp(state: 'none' | 'home' | 'off' | 'on' | 'denied') {
  const push = {
    state: signal(state),
    first: signal(false),
    decline: vi.fn(),
    turnOn: vi.fn(() => Promise.resolve(push.state.set('on'))),
    turnOff: vi.fn(() => Promise.resolve(push.state.set('off'))),
  };
  const install = vi.fn(() => Promise.resolve());
  TestBed.configureTestingModule({
    providers: [
      { provide: Push, useValue: push },
      { provide: PhoneLink, useValue: { install } },
    ],
  });
  const fixture = TestBed.createComponent(PushCard);
  fixture.detectChanges();
  const element = fixture.nativeElement as HTMLElement;
  return {
    push,
    install,
    fixture,
    element,
    buttons: () => [...element.querySelectorAll('button')],
  };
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

  it('lässt sich oben auf der Seite ablehnen', () => {
    const { push, fixture, buttons } = setUp('off');
    push.first.set(true);
    fixture.detectChanges();
    expect(buttons().map((b) => b.textContent.trim())).toEqual(['Ja, bitte', 'Nein, danke']);
    buttons()[1]?.click();
    expect(push.decline).toHaveBeenCalledOnce();
    expect(push.turnOn).not.toHaveBeenCalled();
  });

  it('führt am iPhone erst auf den Startbildschirm', () => {
    const { element, buttons, install } = setUp('home');
    expect(element.textContent).toContain('Startbildschirm');
    expect(buttons()).toHaveLength(1);
    buttons()[0]?.click();
    expect(install).toHaveBeenCalledOnce();
  });

  it('fehlt ganz, wo es nicht geht', () => {
    expect(setUp('none').element.querySelector('section')).toBeNull();
  });
});
