import { provideZonelessChangeDetection } from '@angular/core';

/** Die App läuft ohne Zone; Tests nutzen dieselbe Änderungserkennung. */
export default [provideZonelessChangeDetection()];
