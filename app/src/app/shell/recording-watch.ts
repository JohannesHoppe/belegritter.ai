import { DOCUMENT, type DestroyRef, Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { EMPTY, Subject, catchError, concatMap } from 'rxjs';
import type { UiSeen } from '@protocol';
import { Api } from '../data/api';

const QUIET = 400;
const LATEST = 2000;

/** Nur bei der Entwicklung: Schickt dem Mitschnitt, was in der Oberfläche steht, was der Nutzer darin tut und welche Fehler dabei auftreten. */
@Injectable({ providedIn: 'root' })
export class RecordingWatch {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);

  start(until: DestroyRef): void {
    const { document } = this;
    const window = document.defaultView;
    if (!window) return;
    const out = new Subject<UiSeen>();
    // Der Reihe nach, sonst stünde im Mitschnitt die Folge vor dem Klick.
    const sending = out
      .pipe(concatMap((seen) => this.api.seen(seen).pipe(catchError(() => EMPTY))))
      .subscribe();
    const tell = (seen: Omit<UiSeen, 'page'>) => out.next({ ...seen, page: this.router.url });

    let last = '';
    let since = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const look = () => {
      since = 0;
      const text = document.body.innerText ?? document.body.textContent;
      if (text === last) return;
      last = text;
      tell({ did: 'text', text });
    };
    // Erst wenn die Seite kurz ruht, spätestens aber nach zwei Sekunden.
    const soon = () => {
      since ||= Date.now();
      clearTimeout(timer);
      timer = setTimeout(look, Math.max(0, Math.min(QUIET, since + LATEST - Date.now())));
    };
    const observer = new MutationObserver(soon);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    soon();

    const click = (event: Event) => {
      const at = (event.target as Element).closest('button, a, input, [role]') ?? event.target;
      tell({ did: 'click', name: nameOf(at as HTMLElement) });
    };
    const change = (event: Event) => {
      const field = event.target as HTMLInputElement;
      const name = nameOf(field);
      if (field.type === 'password' || /schlüssel|kennwort/i.test(name)) return;
      const value = ['checkbox', 'radio'].includes(field.type)
        ? String(field.checked)
        : field.value;
      tell({ did: 'change', name, value });
    };
    const problem = (error: unknown) =>
      tell({
        did: 'problem',
        text: error instanceof Error ? (error.stack ?? error.message) : String(error),
      });
    const failed = (event: ErrorEvent) => problem(event.error ?? event.message);
    const rejected = (event: PromiseRejectionEvent) => problem(event.reason);
    document.addEventListener('click', click, true);
    document.addEventListener('change', change, true);
    window.addEventListener('error', failed);
    window.addEventListener('unhandledrejection', rejected);
    // Angular meldet Fehler aus Bausteinen nur in der Konsole.
    const { error } = console;
    console.error = (...all: unknown[]) => {
      error.apply(console, all);
      problem(all.find((a) => a instanceof Error) ?? all.join(' '));
    };

    until.onDestroy(() => {
      clearTimeout(timer);
      observer.disconnect();
      document.removeEventListener('click', click, true);
      document.removeEventListener('change', change, true);
      window.removeEventListener('error', failed);
      window.removeEventListener('unhandledrejection', rejected);
      console.error = error;
      sending.unsubscribe();
    });
  }
}

function nameOf(element: HTMLElement): string {
  const label = (element as HTMLInputElement).labels?.[0]?.textContent;
  const name = element.getAttribute('aria-label') ?? label ?? element.textContent;
  return (name || element.dataset['testid'] || element.tagName).trim().slice(0, 120);
}
