import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { ChatMessage, ChatPage } from '@protocol';
import { Api } from './api';

/**
 * Das Gespräch, soweit es schon geladen ist. Neues kommt hinten dazu, Älteres auf Wunsch vorn; was
 * da ist, bleibt stehen. Eine Suche zeigt nur Treffer und lässt das Geladene unberührt.
 */
@Injectable({ providedIn: 'root' })
export class Talk {
  private readonly api = inject(Api);
  private readonly known = signal<ReadonlyMap<number, ChatMessage>>(new Map());
  private readonly found = signal<ChatPage | null>(null);
  private readonly moreBefore = signal(false);
  private running = false;
  private again = false;

  readonly search = signal('');
  readonly loaded = signal(false);
  readonly failed = signal(false);
  readonly thinking = signal(false);
  readonly ideas = signal<readonly string[]>([]);
  readonly messages = computed(
    () => this.found()?.messages ?? [...this.known().values()].sort((a, b) => a.id - b.id),
  );
  readonly more = computed(() => this.found()?.more ?? this.moreBefore());

  /** Lädt die neuesten Nachrichten. Kommt währenddessen ein weiterer Wunsch, folgt genau ein weiterer Abruf. */
  reload(): void {
    if (this.running) {
      this.again = true;
      return;
    }
    this.running = true;
    this.api.chat().subscribe({
      next: (page) => {
        const newest = Math.max(0, ...this.known().keys());
        // Kam mehr dazu, als eine Seite fasst, bliebe davor eine Lücke. Dann beginnt das Geladene neu.
        const gap = page.more && (page.messages[0]?.id ?? 0) > newest;
        if (gap || !this.loaded()) this.moreBefore.set(page.more);
        this.keep(page.messages, gap);
        this.thinking.set(page.thinking);
        this.ideas.set(page.ideas);
        this.loaded.set(true);
        this.finish(false);
      },
      error: () => this.finish(true),
    });
  }

  async older(): Promise<void> {
    const before = this.messages()[0]?.id;
    if (before === undefined) return;
    const search = this.search();
    try {
      const page = await firstValueFrom(this.api.chat({ before, ...(search ? { search } : {}) }));
      const found = this.found();
      if (search !== this.search()) return;
      if (found) this.found.set({ ...page, messages: [...page.messages, ...found.messages] });
      else {
        this.keep(page.messages);
        this.moreBefore.set(page.more);
      }
    } catch {
      this.failed.set(true);
    }
  }

  /** Zeigt nur Nachrichten, in denen der Text vorkommt; leer zeigt wieder alles. */
  async find(text: string): Promise<void> {
    const search = text.trim();
    this.search.set(search);
    if (!search) {
      this.found.set(null);
      return;
    }
    try {
      const page = await firstValueFrom(this.api.chat({ search }));
      // Eine langsame Antwort auf eine frühere Suche zählt nicht mehr.
      if (search === this.search()) this.found.set(page);
    } catch {
      this.failed.set(true);
    }
  }

  private keep(messages: readonly ChatMessage[], fresh = false): void {
    this.known.update((known) => {
      const next = new Map(fresh ? [] : known);
      for (const message of messages) next.set(message.id, message);
      return next;
    });
  }

  private finish(failed: boolean): void {
    this.failed.set(failed);
    this.running = false;
    if (!this.again) return;
    this.again = false;
    this.reload();
  }
}
