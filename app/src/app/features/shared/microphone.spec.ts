import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { connect, find, get, settle } from '../../testing';
import { UiConfirm } from '../../ui/confirm/ui-confirm';
import { ChatInput } from './chat-input';

describe('Mikrofon', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'mediaDevices');
    document.body.replaceChildren();
  });

  async function open() {
    const track = { stop: vi.fn() };
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: async () => ({ getTracks: () => [track] }) },
    });
    vi.stubGlobal(
      'MediaRecorder',
      class {
        mimeType = 'audio/webm';
        ondataavailable?: (e: { data: Blob }) => void;
        onstop?: () => void;
        start = () => undefined;
        stop = () => {
          this.ondataavailable?.({ data: new Blob(['x']) });
          this.onstop?.();
        };
      },
    );
    vi.stubGlobal(
      'OfflineAudioContext',
      class {
        decodeAudioData = async () => ({ getChannelData: () => Float32Array.of(0, 1, -2) });
      },
    );
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const { http } = connect('work');
    const fixture = TestBed.createComponent(ChatInput);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    return { http, fixture, track };
  }

  it('schreibt das Gesagte ins Feld und schickt es nicht ab', async () => {
    const { http, fixture, track } = await open();
    fixture.componentInstance.text.setValue('Bitte');
    get('chat-microphone').click();
    http.expectOne('/api/speech').flush({ state: 'ready' });
    await settle(fixture);
    http.expectOne('/api/speech/warm').flush(null);
    await settle(fixture);
    expect(get('chat-speech').textContent).toContain('Ich höre dir zu');
    get('chat-microphone').click();
    await vi.waitFor(async () => {
      await settle(fixture);
      expect(get('chat-speech').textContent).toContain('Ich schreibe auf');
    });
    expect(track.stop).toHaveBeenCalled();
    const sent = await vi.waitFor(() => http.expectOne('/api/speech'));
    const values = new Int16Array(await (sent.request.body as Blob).arrayBuffer());
    expect([...values]).toEqual([0, 32767, -32767]);
    sent.flush({ text: 'buche die Belege' });
    await settle(fixture);
    expect(fixture.componentInstance.text.value).toBe('Bitte buche die Belege');
    http.expectNone('/api/chat');
  });

  it('fragt vor dem Laden und nimmt danach nicht ungefragt auf', async () => {
    const { http, fixture } = await open();
    const ask = vi.spyOn(TestBed.inject(UiConfirm), 'confirm').mockResolvedValueOnce(false);
    get('chat-microphone').click();
    http.expectOne('/api/speech').flush({ state: 'missing' });
    await settle(fixture);
    http.expectNone('/api/speech/load');
    ask.mockResolvedValueOnce(true);
    get('chat-microphone').click();
    http.expectOne('/api/speech').flush({ state: 'missing' });
    await settle(fixture);
    http.expectOne('/api/speech/load').flush(null);
    await settle(fixture);
    http.expectNone('/api/speech/warm');
    expect(get('chat-speech').textContent?.trim()).toBe('');
  });

  it('fehlt dem Browser das Mikrofon, fehlt auch der Knopf', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    connect('work');
    const fixture = TestBed.createComponent(ChatInput);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    expect(find('chat-microphone')).toBeNull();
  });
});
