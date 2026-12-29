import { DOCUMENT, InjectionToken, inject } from '@angular/core';

/** Ob diese Oberfläche auf einem gekoppelten Handy läuft. `scripts/phoneApp.ts` trägt dafür die Adresse des Vermittlers in die Seite ein. */
export const ON_PHONE = new InjectionToken<boolean>('ON_PHONE', {
  providedIn: 'root',
  factory: () => 'handy' in inject(DOCUMENT).documentElement.dataset,
});
