import { type Signal, inject, signal } from '@angular/core';
import { type Observable, firstValueFrom } from 'rxjs';
import { errorMessage } from '../../data/api';
import { UiToast } from '../../ui/toast/ui-toast';

/** Schickt für eine Karte immer nur eine Anfrage zur Zeit, sagt Fehler an und lädt danach `source` neu. */
export function sender(source: { reload(): unknown }): {
  pending: Signal<boolean>;
  /** Ohne Antwort lief noch eine andere Anfrage, oder diese ist gescheitert. */
  send<T>(request: Observable<T>): Promise<T | undefined>;
} {
  const toast = inject(UiToast);
  const pending = signal(false);
  return {
    pending: pending.asReadonly(),
    async send<T>(request: Observable<T>): Promise<T | undefined> {
      if (pending()) return undefined;
      pending.set(true);
      try {
        return await firstValueFrom(request);
      } catch (error) {
        toast.error(errorMessage(error));
        return undefined;
      } finally {
        pending.set(false);
        source.reload();
      }
    },
  };
}
