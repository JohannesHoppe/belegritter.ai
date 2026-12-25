import { provideZonelessChangeDetection } from '@angular/core';

/** Die Testumgebung zeichnet nichts, also kommt auch nichts ins Bild. */
globalThis.IntersectionObserver ??= class {
  readonly root = null;
  readonly rootMargin = '';
  readonly scrollMargin = '';
  readonly thresholds = [];
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
};

/** Die App läuft ohne Zone; Tests nutzen dieselbe Änderungserkennung. */
export default [provideZonelessChangeDetection()];
