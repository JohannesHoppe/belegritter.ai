import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Api, errorMessage } from '../../data/api';
import { UiConfirm } from '../../ui/confirm/ui-confirm';
import { UiToast } from '../../ui/toast/ui-toast';

const sampleRate = 16_000;
const longestMs = 5 * 60_000;

/** Nimmt auf, was der Nutzer sagt, und lässt es auf seinem Rechner in Text verwandeln. */
@Injectable()
export class Microphone {
  private readonly api = inject(Api);
  private readonly confirm = inject(UiConfirm);
  private readonly toast = inject(UiToast);

  /** Ohne sichere Verbindung, etwa am Handy im selben Netz, gibt der Browser kein Mikrofon frei. Dort hat die Tastatur eines. */
  readonly possible = 'mediaDevices' in navigator && 'MediaRecorder' in globalThis;
  readonly state = signal<'idle' | 'loading' | 'listening' | 'writing'>('idle');
  /** So viel der Spracherkennung ist schon geladen. */
  readonly percent = signal(0);

  private recorder: MediaRecorder | undefined;
  private gone = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.gone = true;
      this.recorder?.stop();
    });
  }

  /** Beginnt zuzuhören. Der Text kommt, wenn der Nutzer fertig ist, oder gar nicht. */
  async listen(): Promise<string | undefined> {
    if (this.state() !== 'idle') return undefined;
    this.state.set('loading');
    try {
      if (!(await this.prepared())) return undefined;
      const sound = await this.record();
      if (!sound || this.gone) return undefined;
      this.state.set('writing');
      const { text } = await firstValueFrom(this.api.hear(await samples(sound)));
      if (!text) this.toast.error('Ich habe nichts gehört. Ist das richtige Mikrofon eingestellt?');
      return text || undefined;
    } catch (error) {
      if (!this.gone) this.toast.error(problem(error));
      return undefined;
    } finally {
      this.state.set('idle');
    }
  }

  finish(): void {
    this.recorder?.stop();
  }

  private async prepared(): Promise<boolean> {
    const { state, percent } = await firstValueFrom(this.api.speech());
    if (state === 'ready') return true;
    if (state === 'missing') {
      const agreed = await this.confirm.confirm({
        title: 'Mit dem Belegritter sprechen',
        message:
          'Dafür lade ich einmal die Spracherkennung, rund 550 MB. Deine Aufnahme wandle ich auf deinem Rechner in Text um.',
        confirmText: 'Laden',
        cancelText: 'Später',
      });
      if (!agreed) return false;
    }
    this.percent.set(percent ?? 0);
    const look = setInterval(() => {
      this.api.speech().subscribe({
        next: (now) => this.percent.set(now.percent ?? this.percent()),
        // Bricht die Verbindung ab, meldet das schon das Laden selbst.
        error: () => undefined,
      });
    }, 1000);
    try {
      await firstValueFrom(this.api.loadSpeech());
    } finally {
      clearInterval(look);
    }
    // Bis hierher vergehen Minuten. Zuhören soll er erst, wenn der Nutzer es wieder will.
    if (!this.gone) this.toast.success('Jetzt kannst du sprechen. Tippe auf das Mikrofon.');
    return false;
  }

  private async record(): Promise<Blob | undefined> {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    try {
      if (this.gone) return undefined;
      // Während der Nutzer spricht, kommt das Modell schon in den Speicher.
      this.api.warmSpeech().subscribe({ error: () => undefined });
      const recorder = new MediaRecorder(stream);
      this.recorder = recorder;
      const parts: Blob[] = [];
      recorder.ondataavailable = ({ data }) => parts.push(data);
      const ended = new Promise<void>((resolve) => (recorder.onstop = () => resolve()));
      recorder.start();
      this.state.set('listening');
      const limit = setTimeout(() => this.finish(), longestMs);
      await ended;
      clearTimeout(limit);
      return new Blob(parts, { type: recorder.mimeType });
    } finally {
      this.recorder = undefined;
      // Sonst zeigte das Gerät weiter an, dass jemand zuhört.
      for (const track of stream.getTracks()) track.stop();
    }
  }
}

/** Bringt die Aufnahme auf die Form, die das Modell kennt: ein Kanal, 16.000 Werte in der Sekunde. */
async function samples(sound: Blob): Promise<Blob> {
  const context = new OfflineAudioContext(1, 1, sampleRate);
  const values = (await context.decodeAudioData(await sound.arrayBuffer())).getChannelData(0);
  return new Blob([
    Int16Array.from(values, (value) => Math.round(Math.max(-1, Math.min(1, value)) * 32767)),
  ]);
}

function problem(error: unknown): string {
  if (!(error instanceof DOMException)) return errorMessage(error);
  if (error.name === 'NotAllowedError')
    return 'Ich darf dein Mikrofon nicht benutzen. Erlaube es bitte in den Einstellungen deines Rechners.';
  if (error.name === 'NotFoundError') return 'Ich finde kein Mikrofon.';
  return 'Die Aufnahme hat nicht geklappt. Versuch es bitte noch einmal.';
}
