/** Werkzeug für die Entwicklung, kein Teil der Anwendung: docs/mitschnitt.md. */
import { setTimeout as sleep } from 'node:timers/promises';
import type { BrowserContext, Frame, Page } from 'playwright-core';
import { number, type Recorder } from './recorder.ts';

const world = 'belegritter-mitschnitt';
/** Auch sichtbar geschaltet oder ohne eigenen Feldtyp bleiben Kennwörter und TANs draußen. */
const secretField = /passwor|kennwort|(?:^|[^a-z]|photo|push|sms|chip|m)(?:pin|tan)(?:[^a-z]|$)|one-time-code/i;
const quietMs = 400, latestMs = 2000, frameMs = 1500, shotMs = 3000;

/** Läuft in einer eigenen Umgebung neben der Seite. Die Seite selbst sieht davon nichts. Kennwörter bleiben draußen. */
const watcher = `(() => {
  if (globalThis.belegritterWatching) return; globalThis.belegritterWatching = true;
  const tell = (m) => belegritterTell(JSON.stringify(m));
  const name = (e) => (e.getAttribute('aria-label') || e.labels?.[0]?.innerText || e.placeholder || e.name || e.innerText || e.id || '').trim().slice(0, 120);
  const secret = (e) => e.type === 'password' || !!document.querySelector('input[type=password]') || ${secretField}.test([e.name, e.id, e.placeholder, e.autocomplete, name(e)].join(' '));
  addEventListener('click', (e) => { const t = e.composedPath().find((x) => x.matches?.('button,a,input,[role]')) ?? e.target; tell({ did: 'click', on: t.tagName + (t.getAttribute?.('role') ? '[' + t.getAttribute('role') + ']' : ''), name: secret(t) ? '' : name(t)}); }, true);
  addEventListener('change', (e) => { const t = e.target; if (!secret(t)) tell({ did: 'change', on: t.tagName, name: name(t), value: t.type === 'checkbox' || t.type === 'radio' ? t.checked : t.type === 'file' ? [...t.files].map((f) => f.name) : String(t.value ?? '').slice(0, 2000) }); }, true);
  let waiting = false; const changed = () => { if (waiting) return; waiting = true; setTimeout(() => { waiting = false; tell({ did: 'changed' }); }, 300); };
  const start = () => { new MutationObserver(changed).observe(document.documentElement, { childList: true, subtree: true, characterData: true }); changed(); };
  document.documentElement ? start() : addEventListener('DOMContentLoaded', start);
})()`;

/**
 * Hält fest, was im Lexware-Fenster zu sehen ist und was dort geschieht, gleich ob Belegritter oder der Nutzer klickt.
 * `picture` ist das letzte Bild, das ohnehin für die Oberfläche entsteht.
 */
export function watchWindow(recorder: Recorder, picture: () => string | undefined): (context: BrowserContext) => Promise<void> {
  return async (context) => {
    /** Das Bild für die Oberfläche zeigt immer die erste Seite. */
    let filmed: Page | undefined;
    const watch = async (page: Page) => {
      if (!filmed || filmed.isClosed()) filmed = page;
      const session = await context.newCDPSession(page);
      const shot = async () => (await Promise.race([session.send('Page.captureScreenshot', { format: 'jpeg', quality: 60 }).catch(() => undefined), sleep(shotMs, undefined, { ref: false })]))?.data;
      let lastText = '', lastPicture: string | undefined, timer: NodeJS.Timeout | undefined, since = 0;
      const look = async (whole: boolean, why?: string) => {
        if (page.isClosed()) return;
        try {
          const read = (frame: Frame) => frame.evaluate(({ all, secret }) => {
            if (document.querySelector('input[type=password]') || [...document.querySelectorAll('input')].some((e) => new RegExp(secret, 'i').test([e.name, e.id, e.placeholder, e.autocomplete, e.getAttribute('aria-label')].join(' ')))) return { signIn: true as const };
            const copy = all ? document.documentElement.cloneNode(true) as HTMLElement : undefined;
            copy?.querySelectorAll('script, style, link, meta, iframe').forEach((e) => { e.remove(); });
            const fields = [...document.querySelectorAll<HTMLInputElement>('input, textarea')].filter((e) => e.type !== 'hidden' && e.value).map((e) => `${e.name || e.placeholder || e.getAttribute('aria-label') || '?'} = ${e.type === 'checkbox' || e.type === 'radio' ? `${e.value} ${e.checked ? '(an)' : '(aus)'}` : e.value}`);
            return { signIn: false as const, text: [document.body?.innerText ?? '', ...(fields.length > 0 ? ['', 'Felder:', ...fields] : [])].join('\n'), html: copy?.outerHTML };
          }, { all: whole, secret: secretField.source });
          const seen = await read(page.mainFrame());
          // Ein eingebetteter Rahmen kann von einem fremden Server kommen und hängen. Die Seite selbst soll trotzdem dastehen.
          const inside = await Promise.all(page.frames().slice(1).map(async (frame) => ({ frame, seen: await Promise.race([read(frame).catch(() => undefined), sleep(frameMs, undefined, { ref: false })]) })));
          if (seen.signIn || inside.some((f) => f.seen?.signIn)) {
            if (lastText !== 'signIn') recorder.add('window', { page: place(page.url()), signIn: true });
            lastText = 'signIn';
            return;
          }
          const text = [seen.text, ...inside.flatMap(({ frame, seen: part }) => (part?.signIn === false && part.text.trim() === '' ? [] : [`\nRahmen ${place(frame.url())}:`, part?.signIn === false ? part.text : 'Nicht zu lesen.']))].join('\n');
          if (text === lastText && !whole) return;
          lastText = text;
          // Alle übrigen Seiten filmt niemand, etwa die im Hintergrund. Von ihnen gibt es ein eigenes Bild.
          const image = (page === filmed ? picture() : undefined) ?? await shot();
          const nr = recorder.add('window', { page: place(page.url()), ...(why ? { why } : {}) });
          recorder.file(`${number(nr)}.txt`, text);
          if (image && image !== lastPicture) recorder.file(`${number(nr)}.jpg`, Buffer.from(image, 'base64'));
          lastPicture = image;
          if (seen.html) recorder.file(`${number(nr)}.html`, seen.html);
        } catch (error) {
          // Während die Seite wechselt, lässt sie sich nicht lesen. Die neue meldet sich selbst.
          if (!/navigation|destroyed|closed/i.test((error as Error).message)) recorder.add('window', { page: place(page.url()), problem: (error as Error).message });
        }
      };
      // Erst wenn die Seite kurz ruht, spätestens aber nach zwei Sekunden.
      const soon = () => {
        since ||= Date.now();
        clearTimeout(timer);
        timer = setTimeout(() => { since = 0; void look(false); }, Math.max(0, Math.min(quietMs, since + latestMs - Date.now())));
        timer.unref();
      };
      // Ohne Zuhörer schließt Playwright solche Fenster selbst, mit Zuhörer nicht.
      page.on('dialog', (dialog) => { recorder.add('window', { page: place(page.url()), dialog: dialog.message() }); void (dialog.type() === 'beforeunload' ? dialog.accept() : dialog.dismiss()).catch(() => {}); });
      page.on('download', (download) => { recorder.add('window', { page: place(page.url()), download: download.suggestedFilename() }); });
      page.on('framenavigated', (frame) => { if (frame === page.mainFrame()) { recorder.add('window', { opened: place(frame.url()) }); soon(); } });
      page.once('close', () => { clearTimeout(timer); recorder.add('window', { closed: true }); });
      recorder.onTrouble((why) => { void look(true, why); });

      session.on('Runtime.bindingCalled', ({ name, payload }) => {
        if (name !== 'belegritterTell') return;
        const told = JSON.parse(payload) as { did: string };
        if (told.did !== 'changed') recorder.add('action', { page: place(page.url()), ...told });
        soon();
      });
      await session.send('Runtime.enable');
      await session.send('Runtime.addBinding', { name: 'belegritterTell', executionContextName: world });
      await session.send('Page.enable');
      await session.send('Page.addScriptToEvaluateOnNewDocument', { source: watcher, worldName: world, runImmediately: true });
    };
    context.on('page', (page) => { void watch(page).catch((error: unknown) => { recorder.add('window', { problem: (error as Error).message }); }); });
    for (const page of context.pages()) await watch(page);
  };
}

/** Ohne Parameter: Bei der Anmeldung stehen darin einmalige Schlüssel. */
function place(address: string): string {
  const [front = '', hash = ''] = address.split('#');
  return front.split('?')[0]! + (hash ? `#${hash.split('?')[0]!}` : '');
}
