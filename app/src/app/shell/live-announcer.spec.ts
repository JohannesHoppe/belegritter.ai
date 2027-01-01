import { TestBed } from '@angular/core/testing';
import type { Step } from '@protocol';
import { expect, it } from 'vitest';
import { RUNNING, connect } from '../testing';
import { LiveAnnouncer } from './live-announcer';

const step = (text: string, state: Step['state']): Step => ({
  id: 1,
  at: '2026-12-24T18:00:00Z',
  channel: 'local',
  text,
  state,
});

it.each([
  ['Ein Schritt läuft', { steps: [step('Bucht', 'running')], running: RUNNING }, 'Bucht'],
  ['läuft ohne Aufgabe', { steps: [step('Übersetzt', 'running')] }, 'Übersetzt'],
  ['ist fertig', { steps: [step('Gebucht', 'done')] }, 'Fertig. Gebucht'],
  ['ist gescheitert', { steps: [step('Bucht', 'failed')] }, 'Fertig. Fehlgeschlagen: Bucht'],
  ['sagt es schon selbst', { steps: [step('Fertig. 3 Belege.', 'done')] }, 'Fertig. 3 Belege.'],
])('Ansage: %s', async (_name, activity, text) => {
  const { events } = connect('work');
  const fixture = TestBed.createComponent(LiveAnnouncer);
  events.activity(activity);
  await fixture.whenStable();
  expect(fixture.nativeElement.textContent).toBe(text);
});
