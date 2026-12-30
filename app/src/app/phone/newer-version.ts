import { DOCUMENT, Location } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { Talk } from '../data/talk';
import { UiToast } from '../ui/toast/ui-toast';
import { ON_PHONE } from './on-phone';
import { PhoneBackend } from './phone-http';
import { LOAD_PAGE } from './phone-link';

const MARK = 'neue-fassung';
const DRAFT = 'entwurf';
/** So lange muss Ruhe sein, denn beim Anhängen folgt eine Anfrage auf die nächste. */
const QUIET_MS = 300;
const PATIENCE_MS = 60_000;

/**
 * Bleibt die Handy-App offen, während eine neue Fassung online geht, fehlen auf dem Server die Dateien ihrer übrigen Seiten, und ein Tippen bliebe ohne Wirkung. Dann lädt sie sich mit der gewünschten Seite neu.
 * Am Rechner liegt die Oberfläche beim Programm und passt immer dazu.
 */
@Injectable({ providedIn: 'root' })
export class NewerVersion {
  private readonly document = inject(DOCUMENT);
  private readonly location = inject(Location);
  private readonly load = inject(LOAD_PAGE);
  private readonly onPhone = inject(ON_PHONE);
  private readonly requests = inject(PhoneBackend);
  private readonly talk = inject(Talk);
  private readonly toast = inject(UiToast);
  private busy = false;
  private next = '';

  constructor() {
    const kept = this.storage?.getItem(DRAFT);
    this.storage?.removeItem(DRAFT);
    if (kept) this.talk.draft.set(kept);
  }

  /** Eine Seite ließ sich nicht öffnen. */
  async openPage(url: string): Promise<void> {
    if (!this.onPhone || this.busy) return;
    this.busy = true;
    try {
      const target = this.location.prepareExternalUrl(url);
      if (await this.available(target)) {
        if (this.requests.writing) this.toast.info('Ich lade mich gleich neu.');
        if (await this.settled()) return this.reload(target);
      }
      this.toast.error(
        'Diese Seite lässt sich gerade nicht öffnen. Versuch es bitte gleich noch einmal.',
      );
    } finally {
      this.busy = false;
    }
  }

  /** Ein Fenster ließ sich nicht öffnen. Auf der Seite darunter kann etwas Angefangenes stehen, deshalb lädt sie erst nach einem Tippen neu. */
  async openWindow(): Promise<void> {
    const target = this.location.prepareExternalUrl(this.location.path());
    if (!this.onPhone || !(await this.available(target)))
      return this.toast.error(
        'Das lässt sich gerade nicht öffnen. Versuch es bitte gleich noch einmal.',
      );
    this.toast
      .show('Es gibt eine neue Fassung von mir. Lade mich dafür bitte neu.', {
        kind: 'warning',
        action: 'Neu laden',
      })
      .onAction()
      .subscribe(() => void this.settled().then((quiet) => quiet && this.reload(target)));
  }

  /** Nur wenn wirklich eine andere Fassung bereitliegt: Ohne Netz stünde nach dem Neuladen die Fehlerseite des Browsers da. Für dieselbe Fassung geschieht es nur einmal, sonst lüde sie endlos. */
  private async available(target: string): Promise<boolean> {
    // Ohne Speicher fehlt das Zeichen gegen endloses Neuladen.
    if (!this.storage) return false;
    const running = this.document.querySelector('script[src*="main-"]')?.getAttribute('src');
    // `reload` ersetzt auch die Seite im Zwischenspeicher des Browsers, sonst käme beim Neuladen wieder die alte.
    const page = await fetch(target, { cache: 'reload' }).catch(() => undefined);
    const next = page?.ok ? /src="(main-[^"]+)"/.exec(await page.text())?.[1] : undefined;
    if (!running || !next || next === running || this.storage.getItem(MARK) === next) return false;
    this.next = next;
    return true;
  }

  /** Wartet, bis nichts mehr zum Rechner unterwegs ist. Sonst bräche ein Beleg oder ein Ja auf halbem Weg ab. */
  private async settled(): Promise<boolean> {
    const from = Date.now();
    for (let quiet = Date.now(); Date.now() - quiet < QUIET_MS;) {
      if (this.requests.writing) quiet = Date.now();
      if (Date.now() - from > PATIENCE_MS) return false;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    return true;
  }

  private reload(target: string): void {
    this.storage?.setItem(MARK, this.next);
    if (this.talk.draft()) this.storage?.setItem(DRAFT, this.talk.draft());
    this.load(target);
  }

  private get storage(): Storage | undefined {
    try {
      return this.document.defaultView?.sessionStorage;
    } catch {
      return undefined;
    }
  }
}
