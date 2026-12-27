import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';

/**
 * Liest eine Nachricht vor. Nur mit Stimmen, die auf dem Gerät selbst laufen: Andere schickten den
 * Text an den Hersteller des Browsers.
 */
@Injectable()
export class ReadAloud {
  private readonly speech = 'speechSynthesis' in globalThis ? speechSynthesis : undefined;
  private readonly voice = signal<SpeechSynthesisVoice | undefined>(undefined);
  /** Diese Nachricht spricht gerade. */
  private readonly speaking = signal<number | undefined>(undefined);
  /** Hier geht es nach einer Pause weiter. */
  private place: { id: number; sentence: number } | undefined;

  readonly possible = computed(() => this.voice() !== undefined);

  constructor() {
    const { speech } = this;
    if (!speech) return;
    const choose = () => {
      const german = speech.getVoices().filter((v) => v.localService && /^de\b/i.test(v.lang));
      this.voice.set(german.find((v) => v.default) ?? german[0]);
    };
    choose();
    // Der Browser kennt seine Stimmen oft erst kurz nach dem Laden der Seite.
    speech.addEventListener('voiceschanged', choose);
    inject(DestroyRef).onDestroy(() => {
      speech.removeEventListener('voiceschanged', choose);
      this.pause();
    });
  }

  reads(id: number): boolean {
    return this.speaking() === id;
  }

  /** Hält am angefangenen Satz an. Das eigene Anhalten der Browser verliert auf manchen Geräten die Stelle. */
  pause(): void {
    this.speaking.set(undefined);
    this.speech?.cancel();
  }

  toggle(id: number, text: string): void {
    const goesOn = !this.reads(id);
    this.pause();
    if (!goesOn) return;
    if (this.place?.id !== id) this.place = { id, sentence: 0 };
    this.speaking.set(id);
    this.next(sentences(text));
  }

  private next(all: string[]): void {
    const { speech, place } = this;
    const voice = this.voice();
    if (!speech || !place || !voice) return;
    const text = all[place.sentence];
    if (text === undefined) {
      this.place = undefined;
      this.speaking.set(undefined);
      return;
    }
    const spoken = new SpeechSynthesisUtterance(text);
    spoken.voice = voice;
    spoken.lang = voice.lang;
    spoken.onend = () => {
      // Auch ein abgebrochener Satz meldet sein Ende.
      if (this.place !== place || !this.reads(place.id) || this.current !== spoken) return;
      place.sentence++;
      this.next(all);
    };
    spoken.onerror = () => {
      if (this.current === spoken) this.speaking.set(undefined);
    };
    this.current = spoken;
    speech.speak(spoken);
  }
  private current: SpeechSynthesisUtterance | undefined;
}

/** Ein Punkt nach einer Zahl oder Abkürzung beendet keinen Satz: „am 3. Januar“, „z. B.“. */
const sentences = (text: string) =>
  text
    .split(/\n+|(?<=\p{L}{3,}[.!?:]|[!?])\s+(?=\p{Lu})/u)
    .map((s) => s.trim())
    .filter(Boolean);
