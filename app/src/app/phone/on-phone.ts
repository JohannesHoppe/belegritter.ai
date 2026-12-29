import { DOCUMENT, InjectionToken, inject } from '@angular/core';

/** Ob diese Oberfläche auf einem gekoppelten Handy läuft. Der Vermittler kennzeichnet die Seite, die er ausliefert. */
export const ON_PHONE = new InjectionToken<boolean>('ON_PHONE', {
  providedIn: 'root',
  factory: () => 'handy' in inject(DOCUMENT).documentElement.dataset,
});
