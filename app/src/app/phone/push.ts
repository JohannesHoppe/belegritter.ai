import { DOCUMENT, Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { readStored, writeStored } from '../shared/device-storage';
import { PhoneLink } from './phone-link';

const bytes = (text: string) =>
  Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Die Anmeldung geht über Apple oder Google. Antworten sie nicht, soll der Knopf nicht ewig warten. */
const inTime = <T>(work: Promise<T>): Promise<T> =>
  new Promise((done, failed) => {
    const timer = setTimeout(
      () => failed(new DOMException('Keine Antwort', 'TimeoutError')),
      20_000,
    );
    work.then(done, failed).finally(() => clearTimeout(timer));
  });

const declined = 'keine-benachrichtigungen';

/** Benachrichtigungen auf diesem Handy. Der Rechner schickt sie, hier entsteht nur die Erlaubnis dazu. */
@Injectable({ providedIn: 'root' })
export class Push {
  private readonly view = inject(DOCUMENT).defaultView;
  private readonly http = inject(HttpClient);
  private readonly iPhone = inject(PhoneLink).iPhone;
  private key = '';

  /** `home`: Das iPhone erlaubt es nur der App auf dem Startbildschirm. `denied`: Der Nutzer hat es dem Handy verboten. `none`: Hier geht es nicht. */
  readonly state = signal<'none' | 'home' | 'off' | 'on' | 'denied'>('none');

  /** Ob die Frage danach weit oben steht. Gilt, bis die Seite neu öffnet, damit die Karte nach der Antwort nicht wegspringt. */
  readonly first = signal(false);

  async load(): Promise<void> {
    await this.look();
    const open = this.state() === 'off' || this.state() === 'home';
    this.first.set(open && !readStored(declined));
  }

  /** „Nein, danke“: Er fragt nicht noch einmal, einschalten lässt es sich unten auf der Seite. */
  decline(): void {
    writeStored(declined, 'ja');
    this.first.set(false);
  }

  private async look(): Promise<void> {
    if (this.iPhone === 'browser') return this.state.set('home');
    const view = this.view;
    if (!view || !('serviceWorker' in view.navigator) || !('PushManager' in view)) return;
    // Ein älterer Belegritter am Rechner kennt das noch nicht. Dann fehlt die Karte.
    const known = await firstValueFrom(
      this.http.get<{ key: string; endpoint?: string }>('/api/push'),
    ).catch(() => undefined);
    if (!known) return;
    this.key = known.key;
    const worker = await view.navigator.serviceWorker.register('push.js');
    const allowed = view.Notification.permission;
    // Ohne Erlaubnis gibt es keine Anmeldung. Danach zu fragen, hielte die Karte nur auf, wenn der Browser nicht antwortet.
    if (allowed !== 'granted') return this.state.set(allowed === 'denied' ? 'denied' : 'off');
    const now = await worker.pushManager.getSubscription();
    if (now && known.endpoint) {
      // Der Browser tauscht die Adresse von Zeit zu Zeit aus.
      if (now.endpoint !== known.endpoint) await this.tell(now);
      this.state.set('on');
    } else this.state.set('off');
  }

  /** Nur nach einem Tippen: Sonst fragt das iPhone den Nutzer gar nicht erst. */
  async turnOn(): Promise<void> {
    const view = this.view;
    if (!view) return;
    const allowed = await view.Notification.requestPermission();
    if (allowed !== 'granted') return this.state.set(allowed === 'denied' ? 'denied' : 'off');
    const { pushManager } = await view.navigator.serviceWorker.ready;
    // Gehört die alte Erlaubnis zu einem anderen Rechner, nimmt der Browser den neuen Schlüssel nicht an.
    await (await inTime(pushManager.getSubscription()))?.unsubscribe();
    await this.tell(
      await inTime(
        pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: bytes(this.key),
        }),
      ),
    );
    this.state.set('on');
  }

  async turnOff(): Promise<void> {
    await firstValueFrom(this.http.delete('/api/push'));
    const worker = await this.view?.navigator.serviceWorker.ready;
    await (await worker?.pushManager.getSubscription())?.unsubscribe();
    this.state.set('off');
  }

  private async tell(subscription: PushSubscription): Promise<void> {
    const { endpoint, keys } = subscription.toJSON();
    await firstValueFrom(
      this.http.post('/api/push', { endpoint, p256dh: keys?.['p256dh'], auth: keys?.['auth'] }),
    );
  }
}
