/**
 * Verbindet den Server mit den Lexware-Seiten, und nur mit ihnen. Playwright spricht dafür das Protokoll, mit dem sich Chrome fernsteuern lässt; die Nachrichten gehen über die Leitung zwischen Hülle und Server.
 * Einen offenen Anschluss gibt es nicht: Andere Programme kommen so weder an Lexware noch an die Oberfläche.
 */
import type { DownloadItem, Session, WebContents } from 'electron';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { LexwareLine as Message } from '../src/core/lexwareLine.ts';

interface Target { targetId: string; type: string; title: string; url: string; attached: boolean; canAccessOpener: boolean }
/** Eine Seite hat eine Hauptleitung und für `newCDPSession` weitere, die dasselbe hören. */
interface Attached { contents: WebContents; target: Target; main: string; more: Set<string>; stop: () => void }

export class LexwareBridge {
  readonly #pages = new Map<string, Attached>();
  readonly #session: Session;
  readonly #open: () => WebContents;
  readonly #answer: (message: object) => void;
  /** Seiten, die es gab, bevor Playwright danach fragte. */
  readonly #all = new Set<WebContents>();
  /** Von welcher Seite aus sich eine weitere geöffnet hat. */
  readonly #openers = new WeakMap<WebContents, WebContents>();
  /** Leitungen zum ganzen Browser, über die `newCDPSession` seine Seite findet. */
  readonly #roots = new Set<string>();
  #listening = false;
  #downloads: string | undefined;

  /** `open` legt eine weitere, unsichtbare Seite an. */
  constructor(session: Session, open: () => WebContents, answer: (message: object) => void) {
    this.#session = session;
    this.#open = open;
    this.#answer = answer;
    session.on('will-download', this.#download);
  }

  async add(contents: WebContents, opener?: WebContents): Promise<void> {
    if (opener) this.#openers.set(contents, opener);
    this.#all.add(contents);
    contents.once('destroyed', () => { this.#all.delete(contents); });
    if (this.#listening) await this.#attach(contents);
  }

  /** Danach läuft nichts Angefangenes weiter. An den Seiten selbst ändert das nichts. */
  end(): void {
    this.#session.off('will-download', this.#download);
    for (const page of this.#pages.values()) { page.stop(); this.#tell('Target.detachedFromTarget', { sessionId: page.main, targetId: page.target.targetId }); }
    this.#pages.clear();
  }

  async receive(message: Message): Promise<void> {
    const { id, sessionId } = message;
    const told = await this.#run(message).then((result): Message => ({ result: result ?? {} }), (error: unknown): Message => ({ error: { message: (error as Error).message } }));
    this.#answer({ id, ...(sessionId === undefined ? {} : { sessionId }), ...told });
  }

  async #run({ method = '', params = {}, sessionId }: Message): Promise<unknown> {
    if (sessionId === undefined || this.#roots.has(sessionId)) return this.#browser(method, params, sessionId);
    const page = [...this.#pages.values()].find((p) => p.main === sessionId || p.more.has(sessionId));
    if (page) return page.contents.debugger.sendCommand(method, params);
    // Eingebettete Seiten fremder Herkunft haben ihre eigene Leitung. Ihre Kennung vergibt Chromium.
    for (const { contents, more } of this.#pages.values()) if (more.has(`kind:${sessionId}`)) return contents.debugger.sendCommand(method, params, sessionId);
    throw new Error('Diese Seite gibt es nicht mehr.');
  }

  /** Was sich an den ganzen Browser richtet, beantwortet die Brücke selbst. Die übrigen Fenster der Anwendung kommen hier nicht vor. */
  async #browser(method: string, params: Record<string, unknown>, root?: string): Promise<unknown> {
    const targetId = params['targetId'] as string | undefined, page = targetId === undefined ? undefined : this.#pages.get(targetId);
    switch (method) {
      case 'Browser.getVersion': return { protocolVersion: '1.3', product: `Chrome/${process.versions['chrome']}`, revision: '', userAgent: this.#session.getUserAgent(), jsVersion: process.versions.v8 };
      case 'Browser.setDownloadBehavior': this.#downloads = params['downloadPath'] as string | undefined; return {};
      case 'Target.setAutoAttach':
        this.#listening = true;
        // Der Reihe nach: Die erste Seite ist die, in der er arbeitet.
        for (const contents of this.#all) await this.#attach(contents);
        return {};
      case 'Target.getTargetInfo': return { targetInfo: page?.target ?? { targetId: 'lexware', type: 'browser', title: '', url: '', attached: true, canAccessOpener: false } };
      case 'Target.createTarget': {
        const contents = this.#open();
        await contents.loadURL('about:blank');
        await this.add(contents);
        return { targetId: [...this.#pages.values()].find((p) => p.contents === contents)?.target.targetId };
      }
      case 'Target.attachToBrowserTarget': { const sessionId = randomUUID(); this.#roots.add(sessionId); return { sessionId }; }
      case 'Target.closeTarget': page?.contents.close(); return { success: page !== undefined };
      case 'Target.attachToTarget': {
        if (!page) throw new Error('Diese Seite gibt es nicht mehr.');
        const another = randomUUID();
        page.more.add(another);
        this.#tell('Target.attachedToTarget', { sessionId: another, targetInfo: page.target, waitingForDebugger: false }, root);
        return { sessionId: another };
      }
      case 'Target.detachFromTarget': this.#roots.delete(params['sessionId'] as string); for (const { more } of this.#pages.values()) more.delete(params['sessionId'] as string); return {};
      default: throw new Error(`${method} gibt es hier nicht.`);
    }
  }

  async #attach(contents: WebContents): Promise<void> {
    if (contents.isDestroyed() || contents.debugger.isAttached()) return;
    const { debugger: line } = contents;
    line.attach('1.3');
    const { targetInfo } = await line.sendCommand('Target.getTargetInfo') as { targetInfo: Target };
    const main = randomUUID(), more = new Set<string>();
    const hear = (_event: unknown, method: string, params: Record<string, unknown>, from: string) => {
      if (method === 'Target.attachedToTarget') more.add(`kind:${String(params['sessionId'])}`);
      if (method === 'Target.detachedFromTarget') more.delete(`kind:${String(params['sessionId'])}`);
      if (from) { this.#tell(method, params, from); return; }
      this.#tell(method, params, main);
      if (!method.startsWith('Target.')) for (const another of more) if (!another.startsWith('kind:')) this.#tell(method, params, another);
    };
    const gone = () => {
      if (!this.#pages.delete(targetInfo.targetId)) return;
      for (const sessionId of [main, ...more]) if (!sessionId.startsWith('kind:')) this.#tell('Target.detachedFromTarget', { sessionId, targetId: targetInfo.targetId });
    };
    line.on('message', hear);
    line.once('detach', gone);
    const stop = () => { line.off('message', hear); line.off('detach', gone); if (!contents.isDestroyed() && line.isAttached()) line.detach(); };
    const target = { ...targetInfo, attached: true };
    this.#pages.set(target.targetId, { contents, target, main, more, stop });
    this.#tell('Target.attachedToTarget', { sessionId: main, targetInfo: target, waitingForDebugger: false });
  }

  #tell(method: string, params: object, sessionId?: string): void {
    this.#answer({ method, params, ...(sessionId === undefined ? {} : { sessionId }) });
  }

  /** Was Belegritter anstößt, landet bei ihm. Lädt der Nutzer selbst etwas herunter, fragt das System wie gewohnt nach dem Ort. */
  readonly #download = (_event: unknown, item: DownloadItem, contents: WebContents | undefined): void => {
    // Öffnet ein Link dafür eine neue Seite, bleibt die leer. Die Datei gehört dann zu der Seite mit dem Link.
    const from = contents?.getURL() === '' ? this.#openers.get(contents) : contents;
    const page = [...this.#pages.values()].find((p) => p.contents === from);
    if (!page || this.#downloads === undefined) return;
    const guid = randomUUID(), total = item.getTotalBytes();
    item.setSavePath(join(this.#downloads, guid));
    this.#tell('Browser.downloadWillBegin', { frameId: page.target.targetId, guid, url: item.getURL(), suggestedFilename: item.getFilename() });
    item.once('done', (_done, state) => { this.#tell('Browser.downloadProgress', { guid, totalBytes: total, receivedBytes: item.getReceivedBytes(), state: state === 'completed' ? 'completed' : 'canceled' }); });
  };
}
