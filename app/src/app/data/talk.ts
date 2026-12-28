import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { ChatMessage, ChatPage, Idea } from '@protocol';
import { Api } from './api';

/** Das Gespräch, soweit es schon geladen ist. Neues kommt hinten dazu, Älteres auf Wunsch vorn; was da ist, bleibt stehen. Eine Suche zeigt nur Treffer und lässt das Geladene unberührt. */
@Injectable({ providedIn: 'root' })
export class Talk {
  private readonly api = inject(Api);
  private readonly known = signal<ReadonlyMap<number, ChatMessage>>(new Map());
  private readonly found = signal<Pick<ChatPage, 'messages' | 'more'> | null>(null);
  private readonly moreBefore = signal(false);
  private running = false;
  private again = false;
  private loadingOlder = false;
  private turn = 0;
  private readonly loadFailed = signal(false);
  private readonly searchFailed = signal(false);

  /** Was der Nutzer angefangen hat zu schreiben. So übersteht es einen Seitenwechsel. */
  readonly draft = signal('');
  readonly search = signal('');
  readonly loaded = signal(false);
  readonly failed = computed(() => this.loadFailed() || this.searchFailed());
  readonly thinking = signal(false);
  readonly ideas = signal<readonly Idea[]>([]);
  /** Alle Fragen, die auf ein Ja oder Nein warten, auch wenn sie noch nicht geladen sind. */
  readonly waiting = signal<readonly ChatMessage[]>([]);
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
    if (this.search()) void this.refresh();
    this.api.chat().subscribe({
      next: (page) => {
        const newest = Math.max(0, ...this.known().keys());
        // Kam mehr dazu, als eine Seite fasst, bliebe davor eine Lücke. Dann beginnt das Geladene neu.
        const gap = page.more && (page.messages[0]?.id ?? 0) > newest;
        if (gap || !this.loaded()) this.moreBefore.set(page.more);
        this.keep(page.messages, gap);
        this.dropGone(page.messages);
        this.thinking.set(page.thinking);
        this.ideas.set(page.ideas);
        this.waiting.set(page.waiting);
        this.loaded.set(true);
        this.finish(false);
      },
      error: () => this.finish(true),
    });
  }

  async older(): Promise<void> {
    const before = this.messages()[0]?.id;
    if (before === undefined || this.loadingOlder) return;
    const search = this.search();
    this.loadingOlder = true;
    try {
      const page = await firstValueFrom(this.api.chat({ before, ...(search ? { search } : {}) }));
      if (search !== this.search()) return;
      if (search) {
        this.found.update((found) => {
          const newer = (found?.messages ?? []).filter((m) => m.id >= before);
          return { messages: [...page.messages, ...newer], more: page.more };
        });
      } else {
        this.keep(page.messages);
        this.moreBefore.set(page.more);
      }
    } catch {
      (search ? this.searchFailed : this.loadFailed).set(true);
    } finally {
      this.loadingOlder = false;
    }
  }

  /** Eine beantwortete Frage verliert ihre Knöpfe sofort. Neu geladen werden nur die neuesten Nachrichten, sie kann weiter oben stehen. Kommt die Antwort nicht an, macht das Ergebnis es rückgängig. */
  answered(id: number, yes: boolean): () => void {
    const before = this.messages().find((m) => m.id === id);
    this.waiting.update((list) => list.filter((m) => m.id !== id));
    const done = (message: ChatMessage): ChatMessage =>
      message.id === id && message.state === 'waiting'
        ? { ...message, state: yes ? 'accepted' : 'declined' }
        : message;
    this.known.update((known) => new Map([...known].map(([key, m]) => [key, done(m)])));
    this.found.update((found) => found && { ...found, messages: found.messages.map(done) });
    return () => {
      if (!before) return;
      const undone = (message: ChatMessage) => (message.id === id ? before : message);
      this.known.update((known) => new Map([...known].map(([key, m]) => [key, undone(m)])));
      this.found.update((found) => found && { ...found, messages: found.messages.map(undone) });
    };
  }

  /** Zeigt nur Nachrichten, in denen der Text vorkommt; leer zeigt wieder alles. */
  async find(text: string): Promise<void> {
    const search = text.trim();
    this.search.set(search);
    if (search) return this.refresh(true);
    this.found.set(null);
    this.searchFailed.set(false);
  }

  /** Holt die neuesten Treffer. Schon geladene ältere bleiben stehen, außer eine Suche beginnt neu. */
  private async refresh(anew = false): Promise<void> {
    const search = this.search();
    const turn = ++this.turn;
    // Eine langsame Antwort auf eine frühere Suche zählt nicht mehr.
    const outdated = () => turn !== this.turn || search !== this.search();
    try {
      const page = await firstValueFrom(this.api.chat({ search }));
      if (outdated()) return;
      const first = page.messages[0]?.id ?? 0;
      const found = anew ? null : this.found();
      const older = page.more ? (found?.messages ?? []).filter((m) => m.id < first) : [];
      this.found.set({
        messages: [...older, ...page.messages],
        more: older.length ? (found?.more ?? false) : page.more,
      });
      this.searchFailed.set(false);
    } catch {
      if (outdated()) return;
      // Ohne Treffer stünde sonst das ganze Gespräch da, als wäre es das Ergebnis.
      if (anew) this.found.set({ messages: [], more: false });
      this.searchFailed.set(true);
    }
  }

  private keep(messages: readonly ChatMessage[], fresh = false): void {
    this.known.update((known) => {
      const next = new Map(fresh ? [] : known);
      for (const message of messages) next.set(message.id, message);
      return next;
    });
  }

  /** Lädt die Nachrichten bis zu dieser noch einmal, falls sie weiter oben steht als alles, was das Nachladen holt. */
  refetch(id: number): void {
    this.api.chat({ before: id + 1 }).subscribe({
      next: (page) => this.keep(page.messages.filter((m) => this.known().has(m.id))),
      error: () => this.loadFailed.set(true),
    });
  }

  /** Der Server streicht Zeilen wie „Das kommt dran, sobald …“ wieder. Im Abschnitt, den er gerade geliefert hat, gilt nur, was darin steht. */
  private dropGone(newest: readonly ChatMessage[]): void {
    const first = newest[0]?.id;
    if (first === undefined) return;
    const there = new Set(newest.map((m) => m.id));
    this.known.update((known) => new Map([...known].filter(([id]) => id < first || there.has(id))));
  }

  private finish(failed: boolean): void {
    this.loadFailed.set(failed);
    this.running = false;
    if (!this.again) return;
    this.again = false;
    this.reload();
  }
}
