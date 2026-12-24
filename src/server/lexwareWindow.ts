import type { BrowserContext, CDPSession, Page } from 'playwright-core';
import { openBrowser, type OpenBrowser } from '../browser.ts';
import type { Settings } from '../settings.ts';
import type { Live } from './live.ts';

/** Das Lexware-Fenster. Es bleibt zwischen zwei Aufträgen offen, und die Oberfläche bekommt laufend Bilder davon. */
export class LexwareWindow {
  readonly #settings: Pick<Settings, 'visible' | 'profileDir'>;
  readonly #prepare: (context: BrowserContext) => Promise<void>;
  readonly #live: Live;
  #open: { browser: OpenBrowser; page: Page } | undefined;

  /** `prepare` läuft, bevor im Fenster irgendetwas geladen wird. */
  constructor(settings: Pick<Settings, 'visible' | 'profileDir'>, live: Live, prepare: (context: BrowserContext) => Promise<void> = async () => {}) {
    this.#prepare = prepare;
    this.#settings = settings;
    this.#live = live;
  }

  async page(): Promise<Page> {
    if (this.#open && !this.#open.page.isClosed()) return this.#open.page;
    await this.close();
    const browser = await this.#live.step('browser', 'Ich öffne das Lexware-Fenster.', () => openBrowser(this.#settings));
    try {
      await this.#prepare(browser.context);
    } catch (error) {
      await browser.close();
      throw error;
    }
    const page = browser.context.pages()[0] ?? await browser.context.newPage();
    const opened = { browser, page };
    this.#open = opened;
    // Schließt der Nutzer das Fenster, ist das auch ein Stopp.
    const gone = () => {
      if (this.#open !== opened) return;
      this.#open = undefined;
      this.#live.stop();
      this.#live.windowClosed();
    };
    page.once('close', gone);
    void browser.closed.then(gone);
    await this.#film(await browser.context.newCDPSession(page));
    return page;
  }

  async #film(session: CDPSession): Promise<void> {
    session.on('Page.screencastFrame', ({ data, sessionId, metadata }) => {
      this.#live.show(data, metadata.deviceWidth, metadata.deviceHeight);
      // Erst nach der Bestätigung schickt Chrome das nächste Bild. Die Pause hält die Last klein.
      setTimeout(() => { session.send('Page.screencastFrameAck', { sessionId }).catch(() => {}); }, 150);
    });
    await session.send('Page.startScreencast', { format: 'jpeg', quality: 60, maxWidth: 1280, maxHeight: 1000 });
  }

  async close(): Promise<void> {
    const open = this.#open;
    this.#open = undefined;
    if (!open) return;
    this.#live.windowClosed();
    await open.browser.close();
  }
}
