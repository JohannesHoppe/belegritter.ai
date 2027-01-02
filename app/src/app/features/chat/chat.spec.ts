import { Clipboard } from '@angular/cdk/clipboard';
import { TestBed } from '@angular/core/testing';
import type { ChatMessage, ChatPage } from '@protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { connect, find, get, NO_CHAT, RUNNING, settle, type } from '../../testing';
import { Books } from '../../data/books';
import { UiToast } from '../../ui/toast/ui-toast';
import { ChatPageView } from './chat';

const message = (id: number, more: Partial<ChatMessage>): ChatMessage => ({
  id,
  at: '2026-12-24T18:00:00Z',
  by: 'ritter',
  text: `Nachricht ${id}`,
  ...more,
});
const page = (messages: ChatMessage[], more: Partial<ChatPage> = {}): ChatPage => ({
  ...NO_CHAT,
  messages,
  ...more,
});

describe('Gespräch', () => {
  afterEach(() => document.body.replaceChildren());

  async function open(messages: ChatMessage[] = [], more: Partial<ChatPage> = {}) {
    const connected = connect('work');
    const fixture = TestBed.createComponent(ChatPageView);
    document.body.append(fixture.nativeElement);
    const receive = async (next: ChatPage) => {
      connected.serve('chat', next);
      await settle(fixture);
    };
    await receive(page(messages, more));
    return { ...connected, fixture, receive };
  }
  const texts = () =>
    [...document.querySelectorAll('.message .text')].map((e) => e.textContent?.trim());

  it('ein weiter reichendes Ja hat einen eigenen Knopf', async () => {
    const { http, fixture } = await open([
      message(1, { state: 'waiting', yesAlso: 'Und künftig' }),
    ]);
    expect(get('chat-yes-also').textContent).toContain('Und künftig');
    get('chat-yes-also').click();
    expect(http.expectOne('/api/chat/1').request.body).toEqual({ yes: true, also: true });
    await settle(fixture);
  });

  it('stellt eine Erklärung über die Frage, zu der sie gehört, und lässt sie sonst, wo sie ist', async () => {
    await open([
      message(1, {}),
      message(2, { state: 'waiting', yes: 'Buchen' }),
      message(3, { ahead: 2 }),
      message(4, { ahead: 99 }),
    ]);
    expect(texts()).toEqual(['Nachricht 1', 'Nachricht 3', 'Nachricht 2', 'Nachricht 4']);
  });

  it('nennt unter einer Antwort die Quellen mit Stand, öffentliche zum Anklicken', async () => {
    await open([
      message(1, {
        sources: [
          { label: '§ 4 UStG', address: 'https://example.com/ustg', read: '2026-12-27' },
          { label: 'Interne Recherche Nr. A36', read: '2026-12-27' },
        ],
      }),
    ]);
    const box = get('chat-sources');
    expect(box.textContent?.replace(/\s+/g, ' ')).toMatch(
      /Quellen: § 4 UStG \(Stand .*2026\) Interne Recherche Nr\. A36 \(Stand .*2026\)/,
    );
    expect(box.textContent).toContain(
      'Allgemeine Auskunft, keine Steuerberatung. Frag im Zweifel deinen Steuerberater.',
    );
    const links = [...box.querySelectorAll('a')];
    expect(links.map((a) => [a.href, a.target])).toEqual([['https://example.com/ustg', '_blank']]);
  });

  it('führt mit einem Knopf zur Seite für den Antrag, getrennt von den Quellen', async () => {
    await open([
      message(1, {
        sources: [
          {
            label: 'Zum Antrag',
            address: 'https://example.com/antrag',
            read: '2026-12-28',
            form: true,
          },
          { label: '§ 106 SGB IV', address: 'https://example.com/sgb', read: '2026-12-28' },
        ],
      }),
    ]);
    const form = get('chat-form') as HTMLAnchorElement;
    expect([form.textContent?.trim(), form.href, form.target]).toEqual([
      'Zum Antrag',
      'https://example.com/antrag',
      '_blank',
    ]);
    expect(get('chat-sources').textContent).toContain('Quelle:');
    expect(get('chat-sources').textContent).not.toContain('Zum Antrag');
  });

  it('klappt mehr als zwei Quellen ein', async () => {
    const source = (n: number) => ({ label: `Quelle ${n}`, read: '2026-12-27' });
    await open([message(1, { sources: [source(1), source(2), source(3), source(4)] })]);
    const box = get('chat-sources');
    const rest = box.querySelector('details');
    expect(rest?.open).toBe(false);
    expect(rest?.querySelector('summary')?.textContent).toContain('2 weitere');
    expect(rest?.querySelectorAll('li').length).toBe(2);
    expect(box.querySelectorAll('li').length).toBe(4);
  });

  it('eine beantwortete Frage verliert ihre Knöpfe, auch wenn sie nicht mehr bei den neuesten steht', async () => {
    const { http, fixture } = await open([message(1, { state: 'waiting' }), message(2, {})]);
    get('chat-yes').click();
    http.expectOne('/api/chat/1').flush(null);
    await settle(fixture);
    http.expectOne('/api/chat').flush(page([message(2, {})], { more: true }));
    await settle(fixture);
    expect(texts()).toContain('Nachricht 1');
    expect(find('chat-yes')).toBeNull();
  });

  it('kommt das Nein nicht an, ist die Frage wieder offen, auch wenn sie weiter oben steht', async () => {
    const { http, fixture } = await open([message(1, { state: 'waiting' }), message(2, {})]);
    get('chat-no').click();
    await settle(fixture);
    expect(find('chat-no')).toBeNull();
    http.expectOne('/api/chat/1').flush({}, { status: 500, statusText: '' });
    await settle(fixture);
    http
      .expectOne((r) => r.url === '/api/chat' && r.urlWithParams.includes('before=2'))
      .flush(page([message(1, { state: 'waiting' })]));
    http.expectOne('/api/chat').flush(page([message(2, {})], { more: true }));
    await settle(fixture);
    expect(find('chat-no')).not.toBeNull();
  });

  it('was der Server wieder gestrichen hat, verschwindet, Älteres bleibt', async () => {
    const { receive } = await open([message(1, {}), message(2, {}), message(3, {})]);
    await receive(page([message(2, {}), message(4, {})], { more: true }));
    expect(texts()).toEqual(['Nachricht 1', 'Nachricht 2', 'Nachricht 4']);
  });

  it('ein angefangener Satz übersteht den Wechsel der Seite', async () => {
    const { http, fixture } = await open();
    type('chat-text', 'Rechnung an die Mühle über');
    fixture.destroy();
    document.body.replaceChildren();
    const again = TestBed.createComponent(ChatPageView);
    document.body.append(again.nativeElement);
    await settle(again);
    expect(get<HTMLTextAreaElement>('chat-text').value).toBe('Rechnung an die Mühle über');
    get('chat-send').click();
    http.expectOne({ method: 'POST', url: '/api/chat' }).flush(null);
    await settle(again);
    http.expectOne({ method: 'GET', url: '/api/chat' }).flush(NO_CHAT);
    expect(TestBed.inject(Books).chat.draft()).toBe('');
  });

  it('was abgeschickt ist, steht auch nach einem schnellen Seitenwechsel nicht mehr im Feld', async () => {
    const { http, fixture } = await open();
    type('chat-text', 'Buch die Belege');
    get('chat-send').click();
    const failed = vi.spyOn(TestBed.inject(UiToast), 'error');
    fixture.destroy();
    http.expectOne({ method: 'POST', url: '/api/chat' }).flush(null);
    await vi.waitFor(() => http.expectOne({ method: 'GET', url: '/api/chat' }).flush(NO_CHAT));
    await Promise.resolve();
    expect(TestBed.inject(Books).chat.draft()).toBe('');
    expect(failed).not.toHaveBeenCalled();
  });

  it('legt angehängte Belege in den Ordner und fragt danach im Gespräch', async () => {
    const { http } = await open();
    const picker = get<HTMLInputElement>('chat-files');
    Object.defineProperty(picker, 'files', { value: [new File(['a'], 'beleg.pdf')] });
    picker.dispatchEvent(new Event('change'));
    http
      .expectOne((r) => r.method === 'POST' && r.urlWithParams === '/api/inbox?name=beleg.pdf')
      .flush({ folder: '/Belege', waiting: ['beleg.pdf'] });
    const press = await vi.waitFor(() =>
      http.expectOne((r) => r.method === 'POST' && r.body?.press === 'uploadReceipts'),
    );
    press.flush(null);
  });

  it('schickt einen Satz ab und zeigt, dass er gelesen wird', async () => {
    const { http, fixture } = await open();
    expect(find('chat-empty')).not.toBeNull();
    const field = type('chat-text', ' Buch die Belege ');
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    const request = http.expectOne('/api/chat');
    expect(request.request.body).toEqual({ text: 'Buch die Belege' });
    request.flush(null);
    await settle(fixture);
    http
      .expectOne('/api/chat')
      .flush(page([message(1, { by: 'user', text: 'Buch die Belege' })], { thinking: true }));
    await settle(fixture);
    expect(field.value).toBe('');
    expect(get('chat-user').textContent).toContain('Buch die Belege');
    expect(find('chat-thinking')).not.toBeNull();
  });

  it('angehalten läuft und denkt nichts, danach schon', async () => {
    const { events, fixture } = await open([message(1, { state: 'running' })], { thinking: true });
    events.activity({ paused: true, works: [] });
    await settle(fixture);
    expect(find('chat-thinking')).toBeNull();
    expect(find('chat-paused')).not.toBeNull();
    events.activity({ works: [] });
    await settle(fixture);
    expect(find('chat-thinking')).not.toBeNull();
    expect(find('chat-paused')).toBeNull();
  });

  it('antwortet die KI nicht, steht da, dass er es noch einmal probiert', async () => {
    const { events, fixture } = await open([message(1, {})], { thinking: true });
    const work = { id: 1, by: 'agent' as const };
    const step = { id: 1, at: '', work, channel: 'cloud' as const, waits: true as const };
    events.activity({ steps: [{ ...step, text: 'Versuch 2 von 3.', state: 'running' }] });
    await settle(fixture);
    expect(get('chat-thinking').textContent).toContain('Versuch 2 von 3.');
    events.activity({ steps: [{ ...step, text: 'Versuch 2 von 3.', state: 'done' }] });
    await settle(fixture);
    expect(get('chat-thinking').textContent).toContain('Ich denke nach');
  });

  it('fehlt der Assistent, lässt er sich gleich hier einrichten', async () => {
    const { http } = await open([message(1, { page: 'assistant' })]);
    get('chat-assistant').click();
    await vi.waitFor(() => http.expectOne('/api/providers'));
  });

  it('nach dem Postfach fragt er im Gespräch, und nur an der letzten Stelle', async () => {
    await open([message(1, { page: 'mail' }), message(2, { page: 'mail' })]);
    expect(document.querySelectorAll('app-mail-card')).toHaveLength(1);
  });

  it('ein Vorschlag geht mit einem Tippen ab', async () => {
    const { http } = await open();
    get('chat-idea').click();
    expect(http.expectOne('/api/chat').request.body).toEqual({ press: 'openQuestions' });
  });

  it('ein Ja geht genau einmal hinaus, danach gibt es keinen Knopf mehr', async () => {
    const { http, fixture } = await open([message(1, { state: 'waiting', yes: 'Belege buchen' })]);
    expect(get('chat-yes').textContent).toContain('Belege buchen');
    get('chat-yes').click();
    get('chat-yes').click();
    const request = http.expectOne('/api/chat/1');
    expect(request.request.body).toEqual({ yes: true });
    request.flush(null);
    await settle(fixture);
    http.expectOne('/api/chat').flush(page([message(1, { state: 'accepted' })]));
    await settle(fixture);
    expect(find('chat-yes')).toBeNull();
  });

  it('läuft etwas, gehen Ja und Nein trotzdem', async () => {
    const { events, fixture, http } = await open([
      message(1, { state: 'waiting', yes: 'Belege buchen' }),
    ]);
    events.activity({ running: RUNNING });
    await settle(fixture);
    expect(get<HTMLButtonElement>('chat-yes').disabled).toBe(false);
    get('chat-no').click();
    expect(http.expectOne('/api/chat/1').request.body).toEqual({ yes: false });
  });

  it('Älteres kommt vorn dazu und bleibt, wenn Neues eintrifft', async () => {
    const { http, fixture, receive } = await open([message(5, {})], { more: true });
    get('chat-older').click();
    http.expectOne('/api/chat?before=5').flush(page([message(4, {})]));
    await settle(fixture);
    expect(find('chat-older')).toBeNull();
    await receive(page([message(6, {})]));
    expect(texts()).toEqual(['Nachricht 4', 'Nachricht 5', 'Nachricht 6']);
  });

  it('die Suche zeigt nur Treffer und danach wieder alles', async () => {
    const { http, fixture } = await open([message(1, {}), message(2, {})]);
    get('chat-search-toggle').click();
    await settle(fixture);
    type('chat-search', 'Turmfunk');
    http.expectOne('/api/chat?search=Turmfunk').flush(page([message(1, {})]));
    await settle(fixture);
    expect(texts()).toEqual(['Nachricht 1']);
    get('chat-search-toggle').click();
    await settle(fixture);
    expect(texts()).toEqual(['Nachricht 1', 'Nachricht 2']);
  });

  it('wer während der Suche schreibt, sieht danach wieder das Gespräch', async () => {
    const { http, fixture } = await open([message(1, {}), message(2, {})]);
    await search(fixture, 'Belege');
    http.expectOne(url).flush(page([message(1, {})]));
    await settle(fixture);
    type('chat-text', 'Buch die Belege');
    get('chat-send').click();
    http.expectOne((r) => r.method === 'POST' && r.url === '/api/chat').flush(null);
    await settle(fixture);
    expect(find('chat-search')).toBeNull();
    expect(texts()).toEqual(['Nachricht 1', 'Nachricht 2']);
  });

  it('ein Fehlschlag ist als solcher zu hören, nicht nur zu sehen', async () => {
    await open([message(1, { state: 'failed', text: 'Bitte melde dich zuerst an.' })]);
    expect(get('chat-ritter').textContent).toContain('Nicht geklappt:');
  });

  async function search(fixture: { whenStable(): Promise<unknown> }, text: string) {
    get('chat-search-toggle').click();
    await fixture.whenStable();
    type('chat-search', text);
  }
  const url = '/api/chat?search=Belege';

  it('eine beantwortete Frage verliert auch in der Suche ihre Knöpfe', async () => {
    const waiting = message(1, { state: 'waiting', yes: 'Belege buchen' });
    const { http, fixture, receive } = await open([waiting]);
    await search(fixture, 'Belege');
    http.expectOne(url).flush(page([waiting]));
    await settle(fixture);
    expect(find('chat-yes')).not.toBeNull();
    await receive(page([message(1, { state: 'accepted' })]));
    http.expectOne(url).flush(page([message(1, { state: 'accepted' }), message(2, {})]));
    await settle(fixture);
    expect(find('chat-yes')).toBeNull();
    expect(texts()).toEqual(['Nachricht 1', 'Nachricht 2']);
  });

  it('Älteres lädt in der Suche auch bei zwei schnellen Klicks nur einmal', async () => {
    const { http, fixture } = await open([message(9, {})]);
    await search(fixture, 'Belege');
    http.expectOne(url).flush(page([message(5, {})], { more: true }));
    await settle(fixture);
    get('chat-older').click();
    get('chat-older').click();
    http.expectOne((r) => r.urlWithParams.includes('before=5')).flush(page([message(4, {})]));
    await settle(fixture);
    expect(texts()).toEqual(['Nachricht 4', 'Nachricht 5']);
  });

  it('scheitert die Suche, steht nicht das ganze Gespräch als Ergebnis da', async () => {
    const { http, fixture } = await open([message(1, {})]);
    await search(fixture, 'Belege');
    http.expectOne(url).flush(null, { status: 500, statusText: '' });
    await settle(fixture);
    expect(texts()).toEqual([]);
    get('load-error').querySelector('button')?.click();
    http.expectOne('/api/chat').flush(page([message(1, {})]));
    http.expectOne(url).flush(page([message(1, {})]));
    await settle(fixture);
    expect(find('load-error')).toBeNull();
    expect(texts()).toEqual(['Nachricht 1']);
  });

  it('ein Vorschlag löscht nicht, was man gerade schreibt', async () => {
    const { http, fixture } = await open();
    const field = type('chat-text', 'Rechnung an');
    get('chat-idea').click();
    http.expectOne('/api/chat').flush(null);
    await settle(fixture);
    expect(field.value).toBe('Rechnung an');
  });

  it('sagt vor dem Anlegen, dass der Leistungstag nur angenommen ist', async () => {
    const sales = {
      draft: 'd',
      kind: 'invoice' as const,
      customer: 'Mühle Grünwald',
      items: [],
      prices: 'net' as const,
      taxes: [],
      netCents: 100,
      taxCents: 19,
      grossCents: 119,
      date: '2026-12-24',
      serviceDay: '2026-12-24',
    };
    await open([
      message(1, { state: 'waiting', yes: 'Anlegen', sales: { ...sales, serviceAssumed: true } }),
    ]);
    expect(document.body.textContent).toContain('War die Leistung an einem anderen Tag');
  });

  it('fehlt einer Rechnung das Leistungsdatum, sagt die Vorschau das und erfindet keines', async () => {
    const sales = {
      draft: 'd1',
      kind: 'invoice' as const,
      customer: 'Mühle Grünwald',
      items: [],
      prices: 'net' as const,
      taxes: [],
      netCents: 100,
      taxCents: 19,
      grossCents: 119,
      date: '2026-12-24',
    };
    await open([message(1, { state: 'waiting', yes: 'Anlegen', sales })]);
    expect(document.body.textContent).toContain('Ein Leistungsdatum steht nicht darin');
    expect(document.body.textContent).not.toContain('Datum und Leistungsdatum');
  });

  it('nennt in der Vorschau, was ohne Umsatzsteuer ist, statt 0 % auszurechnen', async () => {
    const item = { quantity: 1, unit: 'Stück', unitCents: 6000, cents: 6000 };
    const sales = {
      draft: 'd1',
      kind: 'invoice' as const,
      customer: 'Mühle Grünwald',
      items: [{ ...item, name: 'Stornokosten' }],
      prices: 'net' as const,
      taxes: [{ percent: 0, cents: 0 }],
      netCents: 6000,
      taxCents: 0,
      grossCents: 6000,
      date: '2026-12-24',
    };
    const mixed = {
      ...sales,
      draft: 'd2',
      items: [
        { ...item, name: 'Stornokosten', taxPercent: 0 },
        { ...item, name: 'Material', taxPercent: 19 },
      ],
      taxes: [
        { percent: 19, cents: 1140 },
        { percent: 0, cents: 0 },
      ],
      netCents: 12000,
      taxCents: 1140,
      grossCents: 13140,
    };
    await open([message(1, { state: 'waiting', yes: 'Anlegen', sales })]);
    expect(document.body.textContent).toContain('Ohne Umsatzsteuer');
    expect(document.body.textContent).not.toContain('0 % Umsatzsteuer');
    TestBed.resetTestingModule();
    await open([message(1, { state: 'waiting', yes: 'Anlegen', sales: mixed })]);
    const text = document.body.textContent.replace(/\s+/g, ' ');
    expect(text).toContain('ohne Umsatzsteuer');
    expect(text).toContain('Dazu 19 % Umsatzsteuer');
    expect(text).not.toMatch(/(?:Dazu|mit) 0 %/);
  });

  it('kopiert eine Antwort samt Liste und zeigt, dass es geklappt hat', async () => {
    const { fixture } = await open([message(1, { text: 'Offen sind:', items: ['Strom', 'Holz'] })]);
    const copy = vi.spyOn(TestBed.inject(Clipboard), 'copy').mockReturnValue(true);
    get('chat-copy').click();
    await settle(fixture);
    expect(copy).toHaveBeenCalledWith('Offen sind:\nStrom\nHolz');
    expect(get('chat-copy').innerHTML).toContain('check');
  });

  it('liest mit einer Stimme des Geräts vor, hält an und macht am selben Satz weiter', async () => {
    const spoken: { text: string; onend?: () => void }[] = [];
    const speech = Object.assign(new EventTarget(), {
      getVoices: () => [
        { lang: 'de-DE', localService: false, name: 'Netz' },
        { lang: 'de-DE', localService: true, name: 'Gerät' },
      ],
      speak: (s: { text: string }) => spoken.push(s),
      // Auch ein abgebrochener Satz meldet sein Ende.
      cancel: () => spoken.at(-1)?.onend?.(),
    });
    vi.stubGlobal('speechSynthesis', speech);
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        voice?: { name: string };
        constructor(readonly text: string) {}
      },
    );
    const { fixture } = await open([
      message(1, { text: 'Am 3. Januar ist es fällig. Soll ich zahlen?', items: ['Strom'] }),
    ]);
    const button = get('chat-aloud');
    const said = () => spoken.map((s) => s.text);
    button.click();
    await settle(fixture);
    expect(button.getAttribute('aria-label')).toBe('Pause');
    expect(spoken[0]).toMatchObject({ voice: { name: 'Gerät' } });
    spoken.at(-1)?.onend?.();
    button.click();
    await settle(fixture);
    expect(button.getAttribute('aria-label')).toBe('Vorlesen');
    button.click();
    expect(said()).toEqual(['Am 3. Januar ist es fällig.', 'Soll ich zahlen?', 'Soll ich zahlen?']);
    spoken.at(-1)?.onend?.();
    spoken.at(-1)?.onend?.();
    await settle(fixture);
    expect(said().at(-1)).toBe('Strom');
    expect(button.getAttribute('aria-label')).toBe('Vorlesen');
    vi.unstubAllGlobals();
  });
});
