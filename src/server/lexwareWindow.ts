import { setTimeout as sleep } from 'node:timers/promises';
import type { BrowserContext, CDPSession, Page } from 'playwright-core';
import { openBrowser, type OpenBrowser } from '../browser.ts';
import type { Settings } from '../settings.ts';
import type { Live } from './live.ts';

/** Das Lexware-Fenster. Es bleibt zwischen zwei Aufträgen offen, und die Oberfläche bekommt laufend Bilder davon. */
export class LexwareWindow {
  readonly #settings: Pick<Settings, 'visible' | 'profileDir'>;
  readonly #ours: boolean;
  readonly #prepare: (context: BrowserContext) => Promise<void>;
  readonly #live: Live;
  #open: { browser: OpenBrowser; page: Page; id: string | undefined } | undefined;
  /** Nach einem Stopp verbindet er sich neu mit demselben Fenster. */
  #returning: Promise<void> | undefined;
  /** Unsichtbare Browser und Tabs im Hintergrund, die gerade benutzt werden. */
  readonly #beside = new Set<OpenBrowser>();
  readonly #tabs = new Set<string>();

  /** `prepare` läuft, bevor im Fenster irgendetwas geladen wird. */
  constructor(settings: Pick<Settings, 'visible' | 'profileDir'>, live: Live, prepare: (context: BrowserContext) => Promise<void> = async () => {}, { ours = false }: { /** Darin steht nur Erfundenes, der Nutzer arbeitet dort nie selbst. */ ours?: boolean } = {}) {
    this.#ours = ours;
    this.#prepare = prepare;
    this.#settings = settings;
    this.#live = live;
    live.whenCut(() => { this.#returning = this.#letGo(this.#returning).catch(() => {}); });
  }

  /**
   * Trennt die Verbindung zum Fenster, damit nichts Angefangenes weiterläuft, auch kein Klick, der noch auf seinen Knopf wartet.
   * Das Fenster bleibt genau so stehen, und der Nutzer kann darin weiterarbeiten. Danach verbindet sich Belegritter neu, um wieder zuzusehen.
   */
  async #letGo(before: Promise<void> | undefined): Promise<void> {
    const open = this.#open;
    this.#open = undefined;
    // Ohne Verbindung fragten die erfundenen Seiten das echte Lexware.
    await Promise.all([this.#ours ? open?.browser.close() : open?.browser.leave(), ...[...this.#beside].map((b) => (b.found ? b.leave() : b.close()))]);
    // Ein zweiter Stopp kurz nach dem ersten findet nichts mehr vor. Bereit ist das Fenster trotzdem erst, wenn der erste fertig ist.
    await before;
    if (!open) return;
    if (this.#ours) return this.#live.windowClosed();
    const browser = await openBrowser(this.#settings);
    await this.#prepare(browser.context);
    let mine: Page | undefined;
    for (const page of browser.context.pages()) {
      const id = await idOf(page);
      if (id === open.id) mine = page;
      else if (id !== undefined && this.#tabs.has(id)) await page.close();
    }
    this.#tabs.clear();
    // Die anderen Tabs gehören dem Nutzer.
    await this.#keep(browser, mine ?? await browser.context.newPage());
  }

  async page(): Promise<Page> {
    await this.#returning;
    if (this.#open && !this.#open.page.isClosed()) return this.#open.page;
    await this.close();
    const browser = await this.#live.step('browser', 'Ich öffne das Lexware-Fenster.', () => openBrowser(this.#settings));
    try {
      await this.#prepare(browser.context);
    } catch (error) {
      await browser.close();
      throw error;
    }
    // War das Fenster schon offen, gehören seine Tabs dem Nutzer. Nur in einem frisch geöffneten ist der erste frei.
    return this.#keep(browser, (browser.found ? undefined : browser.context.pages()[0]) ?? await browser.context.newPage());
  }

  async #keep(browser: OpenBrowser, page: Page): Promise<Page> {
    const opened = { browser, page, id: await idOf(page) };
    this.#open = opened;
    // Schließt der Nutzer das Fenster, ist das auch ein Stopp.
    const gone = () => {
      if (this.#open !== opened) return;
      this.#open = undefined;
      this.#live.stopRunning();
      this.#live.windowClosed();
    };
    page.once('close', gone);
    void browser.closed.then(gone);
    await this.#film(await browser.context.newCDPSession(page));
    return page;
  }

  /**
   * Für Arbeit, um die der Nutzer nicht gebeten hat: Ist sein Fenster offen, geschieht sie in einem Tab im Hintergrund, sonst in einem unsichtbaren Browser mit derselben Anmeldung.
   * Was er gerade vor sich hat, bleibt in beiden Fällen, wie es ist.
   */
  async aside<T>(work: (page: Page) => Promise<T>): Promise<T> {
    const beside = async (context: BrowserContext) => {
      const page = await backgroundTab(context), id = await idOf(page);
      if (id !== undefined) this.#tabs.add(id);
      try { return await work(page); } finally {
        // Hat ein Stopp die Verbindung getrennt, schließt der Tab erst nach dem neuen Verbinden.
        if (await page.close().then(() => true, () => false) && id !== undefined) this.#tabs.delete(id);
      }
    };
    await this.#returning;
    if (this.#open && !this.#open.page.isClosed()) return beside(this.#open.browser.context);
    const browser = await openBrowser({ ...this.#settings, visible: false });
    this.#beside.add(browser);
    try {
      await this.#prepare(browser.context);
      // Ein Fenster kann auch ohne unsere Seite noch offen sein, etwa nach einem Absturz oder wenn der Nutzer nur diesen Tab geschlossen hat. Es gehört ihm.
      return await (browser.found ? beside(browser.context) : work(browser.context.pages()[0] ?? await browser.context.newPage()));
    } finally { this.#beside.delete(browser); await (browser.found ? browser.leave() : browser.close()); }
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
    await this.#returning;
    const open = this.#open;
    this.#open = undefined;
    if (!open) return;
    this.#live.windowClosed();
    await open.browser.close();
  }
}

/** `newPage` brächte den Tab nach vorn und nähme dem Nutzer die Tastatur weg. */
async function backgroundTab(context: BrowserContext): Promise<Page> {
  const session = await context.browser()!.newBrowserCDPSession();
  try {
    // Nur der Tab mit dieser Kennung ist unserer. Der Nutzer kann im selben Augenblick selbst einen öffnen.
    const { targetId } = await session.send('Target.createTarget', { url: 'about:blank', background: true });
    for (const deadline = Date.now() + 10_000; Date.now() < deadline; await sleep(50)) {
      for (const page of context.pages()) if (await idOf(page) === targetId) return page;
    }
    throw new Error('Im Lexware-Fenster ließ sich kein weiterer Tab öffnen.');
  } finally { await session.detach().catch(() => {}); }
}

async function idOf(page: Page): Promise<string | undefined> {
  const session = await page.context().newCDPSession(page).catch(() => undefined);
  try { return (await session?.send('Target.getTargetInfo'))?.targetInfo.targetId; } catch { return undefined; } finally { await session?.detach().catch(() => {}); }
}
