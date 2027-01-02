/** Lexware im Fenster des Belegritters. Die Oberfläche hält rechts einen Platz frei, und die Hülle legt das echte Lexware genau dorthin. Es ist das Chromium, das in Electron ohnehin steckt: Niemand muss dafür einen bestimmten Browser haben. */
import { app, BrowserWindow, session, WebContentsView, type Session, type WebContents } from 'electron';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import type { LexwareLine, LexwareNews, LexwareOrder } from '../src/core/lexwareLine.ts';
import type { LexwareShown, Place } from '../src/server/protocol.ts';
import { bringBackSignIn, keepSignIn, type Lock } from './keptSignIn.ts';
import { LexwareBridge } from './lexwareBridge.ts';

/** Für schmaler hält sich Lexware nie, in einem engen Bereich erscheint es verkleinert. Darunter blendet es Knöpfe aus, etwa *Export* in der Belegliste (gesehen am 01.01.2027 bei 960). Per Code ließen sie sich noch auslösen, aber der Nutzer sähe sie nicht und käme mit der Maus nicht heran. */
const leastWidth = 1024;
/** So groß ist eine Seite, die niemand sieht. */
const usual = { width: 1280, height: 900 };
const look = { contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, spellcheck: false, backgroundThrottling: false };
// Danach richtet sich, in welcher Sprache sich Lexware zeigt.
app.commandLine.appendSwitch('lang', 'de');
const mayOpen = (url: string) => /^(https:|blob:|about:blank)/.test(url);

/** Ein Profil mit seiner Anmeldung. Die Seiten darin liegen übereinander, zu sehen ist die oberste: Aus Lexware heraus öffnet sich manches als neue Seite, etwa ein PDF. */
interface Profile { session: Session; keep: () => Promise<void>; views: WebContentsView[]; line?: Line }
interface Line { bridge: LexwareBridge; profile: Profile; hidden: Set<BrowserWindow>; visible: boolean }

export class LexwareArea {
  readonly #window: () => BrowserWindow | undefined;
  readonly #tell: (news: LexwareNews) => void;
  readonly #changed: (shown: LexwareShown | null) => void;
  readonly #profiles = new Map<string, Promise<Profile>>();
  readonly #lines = new Map<number, Line>();
  /** Das zuletzt geöffnete Profil mit einer Seite ist zu sehen. */
  #front: Profile | undefined;
  #place: Place | null = null;
  /** Nicht zu sehen, behält Lexware seine Größe. Sonst ordnete sich die Seite mitten in der Arbeit um. */
  #last: Place = { x: 0, y: 0, ...usual };
  /** Wird das Fenster größer, muss Lexware am Rand mitwandern. */
  #beholder: BrowserWindow | undefined;
  #locked = false;
  /** Mausereignisse, die Belegritter selbst gerade schickt. */
  #own: { x: number; y: number }[] = [];

  readonly #lock: () => Lock | undefined;

  /** `lock`: Damit verschlüsselt er die Anmeldung, die einen Neustart überdauert. */
  constructor(window: () => BrowserWindow | undefined, tell: (news: LexwareNews) => void, changed: (shown: LexwareShown | null) => void, lock: () => Lock | undefined = () => undefined) {
    this.#window = window;
    this.#tell = tell;
    this.#changed = changed;
    this.#lock = lock;
  }

  /** Beim Beenden ist das Fenster schon weg, wenn die Seiten darin schließen. */
  get #frame(): BrowserWindow | undefined { const window = this.#window(); return window?.isDestroyed() ? undefined : window; }
  get shown(): LexwareShown | null {
    const contents = this.#top?.webContents;
    if (!contents) return null;
    const url = contents.getURL();
    // Ein PDF aus Lexware hat eine eigene Adresse, gehört aber zu Lexware.
    const { origin } = new URL(url || 'about:blank');
    return { host: origin === 'null' ? '' : new URL(origin).host, title: contents.getTitle(), extra: this.#filled.length > 1 };
  }
  /** Eine weitere Seite zählt erst, wenn etwas darauf steht. */
  get #filled(): WebContentsView[] { return (this.#front?.views ?? []).filter((v, i) => i === 0 || v.webContents.getURL() !== ''); }
  get #top(): WebContentsView | undefined { return this.#filled.at(-1); }

  async receive(order: LexwareOrder): Promise<void> {
    if ('locked' in order) { this.#locked = order.locked; return; }
    const { line: id } = order, line = this.#lines.get(id);
    if (order.do === 'send') { if (line) this.#pass(line, order.message); return; }
    if (order.do === 'open') {
      try { this.#tell({ line: id, opened: await this.#open(id, order) }); } catch (error) { this.#tell({ line: id, problem: (error as Error).message }); }
      return;
    }
    if (line) await this.#end(id, line, order.do === 'close');
    this.#tell({ line: id, gone: true });
  }

  /** Was Belegritter selbst klickt, kommt auf demselben Weg an wie die Maus des Nutzers. */
  #pass(line: Line, message: LexwareLine): void {
    if (message.method === 'Input.dispatchMouseEvent') {
      const { x, y } = message.params as { x: number; y: number }, zoom = this.#top?.webContents.getZoomFactor() ?? 1, mine = { x: x * zoom, y: y * zoom };
      this.#own.push(mine);
      void line.bridge.receive(message).finally(() => { this.#own = this.#own.filter((o) => o !== mine); });
    } else void line.bridge.receive(message);
  }

  async #open(id: number, { profile: path, visible, fleeting }: { profile: string; visible: boolean; fleeting: boolean }): Promise<boolean> {
    const profile = await this.#profile(path, fleeting), found = visible && profile.views.length > 0;
    const hidden = new Set<BrowserWindow>();
    const beside = () => this.#beside(profile, hidden, (contents, opener) => { void bridge.add(contents, opener); });
    const bridge: LexwareBridge = new LexwareBridge(profile.session, beside, (heard) => { this.#tell({ line: id, heard }); });
    const line: Line = { bridge, profile, hidden, visible };
    this.#lines.set(id, line);
    if (!visible) {
      const contents = beside();
      await contents.loadURL('about:blank');
      await bridge.add(contents);
      return false;
    }
    profile.line = line;
    if (!found) {
      const view = this.#view(profile);
      await view.webContents.loadURL('about:blank');
    }
    for (const view of profile.views) await bridge.add(view.webContents);
    this.#front = profile;
    this.#arrange();
    return found;
  }

  async #end(id: number, line: Line, close: boolean): Promise<void> {
    this.#lines.delete(id);
    const { profile } = line;
    // Was der Nutzer vor sich hat, bleibt stehen. Nur wenn Belegritter selbst schließt, geht es mit.
    if (close && line.visible) await Promise.all(profile.views.map(({ webContents }) => new Promise<void>((resolve) => { webContents.once('destroyed', () => { resolve(); }); webContents.close(); })));
    line.bridge.end();
    for (const window of line.hidden) window.destroy();
    if (profile.line === line) delete profile.line;
    // Ein Schlüsselbund, der auf sein Kennwort wartet, soll das Schließen nicht aufhalten.
    await Promise.race([profile.keep(), sleep(2000)]);
  }

  /** Der Server ist weg. Die Seiten bleiben, bis er wieder da ist. */
  async release(): Promise<void> {
    this.#locked = false;
    // Während er wartet, kann schon die Leitung des neuen Servers dazukommen. Die gehört nicht dazu.
    for (const [id, line] of [...this.#lines]) await this.#end(id, line, false);
  }

  #profile(path: string, fleeting: boolean): Promise<Profile> {
    let known = this.#profiles.get(path);
    if (!known) { known = this.#prepare(path, fleeting); this.#profiles.set(path, known); }
    return known;
  }

  async #prepare(path: string, fleeting: boolean): Promise<Profile> {
    // Ein Profil mit Ordner hält Electron offen, bis die Anwendung endet. Unter Windows ließe sich der Ordner so lange nicht löschen. Ohne „persist:“ im Namen bleibt alles im Arbeitsspeicher.
    const own = fleeting ? session.fromPartition(path) : session.fromPath(join(path, 'fenster')), file = join(path, 'fenster', 'anmeldung.json');
    own.setUserAgent(own.getUserAgent(), 'de-DE,de,en-US,en');
    // Das Wörterbuch käme von Google.
    own.setSpellCheckerEnabled(false);
    // Mikrofon, Kamera und Standort braucht Lexware hier nicht.
    const allowed = (permission: string) => permission === 'clipboard-sanitized-write';
    own.setPermissionRequestHandler((_contents, permission, allow) => { allow(allowed(permission)); });
    own.setPermissionCheckHandler((_contents, permission) => allowed(permission));
    const lock = this.#lock();
    if (!fleeting) await bringBackSignIn(own.cookies, file, lock);
    // Nacheinander, sonst könnte ein älterer Stand den neueren überschreiben.
    let turn = Promise.resolve();
    const keep = async () => fleeting ? undefined : turn = turn.then(() => keepSignIn(own.cookies, file, lock)).catch((error: unknown) => { console.error(`Die Anmeldung ließ sich nicht aufheben: ${(error as Error).message}`); });
    let soon: NodeJS.Timeout | undefined;
    own.cookies.on('changed', () => { clearTimeout(soon); soon = setTimeout(() => void keep(), 500); });
    const profile: Profile = { session: own, keep: async () => { clearTimeout(soon); await keep(); }, views: [] };
    // Kam aus einer neuen Seite nur eine Datei, bliebe sie sonst leer zurück.
    own.on('will-download', (_event, item, contents) => {
      if (contents.getURL() === '') item.once('done', () => { if (!contents.isDestroyed()) contents.close(); });
    });
    return profile;
  }

  #view(profile: Profile, options: Electron.WebContentsViewConstructorOptions = {}): WebContentsView {
    const view = new WebContentsView({ ...options, webPreferences: { ...look, session: profile.session } }), { webContents: contents } = view;
    profile.views.push(view);
    this.#watch(contents);
    contents.setWindowOpenHandler(({ url }) => (mayOpen(url) ? {
      action: 'allow', outlivesOpener: true, createWindow: (given) => {
        const { webContents } = this.#view(profile, given as Electron.WebContentsViewConstructorOptions);
        void profile.line?.bridge.add(webContents, contents);
        this.#arrange();
        return webContents;
      },
    } : { action: 'deny' }));
    contents.on('before-mouse-event', (event, mouse) => { this.#mouse(event, mouse); });
    // Tasten, die Belegritter drückt, kommen hier nicht vorbei. Ein Druck des Nutzers landete sonst mitten in einem Feld, das gerade ausgefüllt wird.
    contents.on('before-input-event', (event) => { if (this.#locked) event.preventDefault(); });
    contents.on('did-navigate', () => { this.#arrange(); });
    contents.on('page-title-updated', () => { this.#report(); });
    contents.once('destroyed', () => {
      profile.views = profile.views.filter((v) => v !== view);
      this.#frame?.contentView.removeChildView(view);
      if (this.#front === profile && profile.views.length === 0) this.#front = undefined;
      this.#arrange();
    });
    return view;
  }

  /** Für Arbeit, um die der Nutzer nicht gebeten hat. Zu sehen ist sie nie. */
  #beside(profile: Profile, hidden: Set<BrowserWindow>, add: (contents: WebContents, opener: WebContents) => void, given: Electron.BrowserWindowConstructorOptions = {}): WebContents {
    const window = new BrowserWindow({ ...given, ...usual, show: false, webPreferences: { ...look, offscreen: true, session: profile.session } });
    hidden.add(window);
    window.once('closed', () => { hidden.delete(window); });
    this.#watch(window.webContents);
    window.webContents.setWindowOpenHandler(({ url }) => (mayOpen(url) ? {
      action: 'allow', outlivesOpener: true, createWindow: (options) => {
        const contents = this.#beside(profile, hidden, add, options);
        add(contents, window.webContents);
        return contents;
      },
    } : { action: 'deny' }));
    return window.webContents;
  }

  #watch(contents: WebContents): void {
    // Sind auf einer Seite noch Eingaben offen, bliebe Electron ohne ein Wort darauf stehen und ließe sich auch nicht schließen.
    contents.on('will-prevent-unload', (event) => { event.preventDefault(); });
  }

  /** Solange er arbeitet, geht kein Klick des Nutzers dazwischen. Der erste hält ihn an, danach gehört Lexware dem Nutzer. */
  #mouse(event: { preventDefault(): void }, { type, x, y }: { type: string; x: number; y: number }): void {
    if (!this.#locked || this.#own.some((o) => Math.abs(o.x - x) <= 2 && Math.abs(o.y - y) <= 2)) return;
    event.preventDefault();
    if (type === 'mouseDown') this.#tell({ touched: true });
  }

  /** Wo die Oberfläche den Platz freihält. Ohne Platz ist Lexware nicht zu sehen, arbeitet aber weiter. */
  place(place: Place | null): void {
    this.#place = place;
    if (place) this.#last = place;
    this.#arrange();
  }

  async picture(): Promise<string> {
    const image = await this.#top?.webContents.capturePage();
    return image && !image.isEmpty() ? `data:image/jpeg;base64,${image.toJPEG(85).toString('base64')}` : '';
  }

  /** Schließt, was sich über Lexware geöffnet hat. */
  closeExtra(): void {
    if (this.#filled.length > 1) this.#top?.webContents.close();
  }

  #arrange(): void {
    const window = this.#frame, top = this.#top;
    if (!window) return;
    if (this.#beholder !== window) { this.#beholder = window; window.on('resize', () => { this.#arrange(); }); }
    for (const view of this.#front?.views ?? []) if (!window.contentView.children.includes(view)) window.contentView.addChildView(view);
    for (const view of window.contentView.children) if (view instanceof WebContentsView) view.setVisible(view === top);
    if (top && !top.webContents.isDestroyed()) {
      const zoom = window.webContents.getZoomFactor(), [right, bottom] = window.getContentSize() as [number, number], { x, y, width, height } = this.#last;
      // Ohne Platz lehnt es unten rechts am Rand, und die runde Ecke lässt nichts davon sehen. Ganz draußen oder ausgeschaltet bekäme eine neue Seite keine Größe, und jeder Klick von Belegritter liefe ins Leere.
      const at = { x: this.#place ? Math.round(x * zoom) : right - 1, y: this.#place ? Math.round(y * zoom) : bottom - 1, width: Math.round(width * zoom), height: Math.round(height * zoom) };
      top.setBounds(at);
      top.setBorderRadius(12);
      top.webContents.setZoomFactor(Math.min(1, at.width / leastWidth));
    }
    this.#report();
  }

  #report(): void { this.#changed(this.shown); }
}
