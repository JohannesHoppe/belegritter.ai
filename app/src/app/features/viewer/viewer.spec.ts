import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import type { DocumentView } from '@protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { connect, find, get } from '../../testing';
import { Viewer } from './viewer';

const VIEW: DocumentView = {
  id: 'b1',
  title: 'Turmfunk',
  type: 'Ausgabe',
  state: 'offen',
  number: 'TF-20',
  date: '2026-12-02',
  grossCents: 3990,
  shares: [{ category: 'Telekommunikation', grossCents: 3990, taxPercent: 19 }],
  files: 1,
};
const wait = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('Ansicht im Großen', () => {
  afterEach(() => {
    TestBed.inject(MatDialog).closeAll();
    document.body.replaceChildren();
  });

  async function open() {
    URL.createObjectURL = vi.fn(() => 'blob:foto');
    URL.revokeObjectURL = vi.fn();
    const server = connect('read');
    const viewer = TestBed.inject(Viewer);
    await viewer.open({ kind: 'document', id: 'b1', label: 'Turmfunk' });
    TestBed.tick();
    return { ...server, viewer };
  }

  it('zeigt ein Foto mit den Angaben und lässt es größer werden', async () => {
    const { http } = await open();
    http.expectOne('/api/documents/b1').flush(VIEW);
    await wait();
    http.expectOne('/api/documents/b1?file=0').flush(new Blob(['x'], { type: 'image/jpeg' }));
    await wait();
    TestBed.tick();
    expect(get('viewer-title').textContent).toContain('Turmfunk');
    expect(document.body.textContent).toContain('Telekommunikation');
    expect(get('viewer-image').style.width).toBe('100%');
    get('viewer-larger').click();
    TestBed.tick();
    expect(get('viewer-image').style.width).toBe('150%');
    expect(get('viewer-download').getAttribute('download')).toBe('Turmfunk TF-20.jpg');
  });

  it('blättert mit Pfeiltasten und Knöpfen durch mehrere Dateien und hält an den Enden an', async () => {
    const { http } = await open();
    http.expectOne('/api/documents/b1').flush({ ...VIEW, files: 2 });
    const answer = async (file: number) => {
      await wait();
      const photo = new Blob(['x'], { type: 'image/jpeg' });
      http.expectOne(`/api/documents/b1?file=${file}`).flush(photo);
      await wait();
      TestBed.tick();
    };
    const press = (key: string) => document.dispatchEvent(new KeyboardEvent('keydown', { key }));
    await answer(0);
    expect(get('viewer-place').textContent).toBe('Datei 1 von 2');
    press('ArrowLeft');
    press('ArrowRight');
    await answer(1);
    expect(get('viewer-place').textContent).toBe('Datei 2 von 2');
    press('ArrowRight');
    get('viewer-back').click();
    await answer(0);
    http.verify();
  });

  it('bietet bei einem einzelnen Foto kein Blättern an', async () => {
    const { http } = await open();
    http.expectOne('/api/documents/b1').flush(VIEW);
    await wait();
    http.expectOne('/api/documents/b1?file=0').flush(new Blob(['x'], { type: 'image/jpeg' }));
    await wait();
    TestBed.tick();
    expect(find('viewer-place')).toBeNull();
  });

  it('zeigt einen Entwurf mit Positionen, Steuer und Summe', async () => {
    const { http } = await open();
    const preview = {
      draft: 'b1',
      kind: 'invoice',
      customer: 'Kindergarten Zwergenburg',
      items: [{ name: 'Yogastunde', quantity: 6, unit: 'Stunde', unitCents: 7000, cents: 42000 }],
      prices: 'vatfree',
      taxes: [],
      netCents: 42000,
      taxCents: 0,
      grossCents: 42000,
      date: '2026-12-26',
    };
    http.expectOne('/api/documents/b1').flush({ ...VIEW, files: 0, preview });
    await wait();
    TestBed.tick();
    expect(get('viewer-draft').textContent).toContain('Yogastunde');
    expect(get('viewer-draft').textContent).toContain('Ohne Umsatzsteuer');
    expect(find('viewer-why')).toBeNull();
  });

  it('sagt, warum es zu einem Entwurf kein Blatt gibt', async () => {
    const { http } = await open();
    http.expectOne('/api/documents/b1').flush({ ...VIEW, files: 0, why: 'Noch ein Entwurf.' });
    await wait();
    TestBed.tick();
    expect(get('viewer-why').textContent).toContain('Noch ein Entwurf.');
    expect(find('viewer-download')).toBeNull();
  });

  it('nennt den Grund des Servers, wenn eine Datei nicht zu zeigen ist', async () => {
    const { http } = await open();
    http.expectOne('/api/documents/b1').flush(VIEW);
    await wait();
    const body = new Blob([JSON.stringify({ code: 'file', message: 'Die Datei fehlt.' })]);
    http.expectOne('/api/documents/b1?file=0').flush(body, { status: 409, statusText: 'Conflict' });
    await wait();
    TestBed.tick();
    expect(get('viewer-problem').textContent).toContain('Die Datei fehlt.');
  });

  it('öffnet nie zwei auf einmal und zeigt Umsätze ohne Nachfrage beim Server', async () => {
    const { http, viewer } = await open();
    http.expectOne('/api/documents/b1').flush({ ...VIEW, files: 0 });
    await viewer.open({ kind: 'transaction', id: 'u9', label: 'Burgbank' });
    TestBed.tick();
    await vi.waitFor(() => expect(TestBed.inject(MatDialog).openDialogs).toHaveLength(1));
    http.expectNone('/api/documents/u9');
  });

  it('sagt zu einer abgehakten Zahlung dasselbe wie die Liste und zeigt die Notiz', async () => {
    const { http, events } = connect('work', [], true);
    events.send({ type: 'changed', what: ['transactions'] });
    await TestBed.inject(Viewer).open({ kind: 'transaction', id: 'u9', label: 'Burgbank' });
    TestBed.tick();
    http.expectOne('/api/transactions').flush([
      {
        id: 'u9',
        name: 'Burgbank',
        date: '2026-12-01',
        purpose: '',
        account: 'Giro',
        cents: -5000,
        openCents: -2000,
        state: 'open',
        settled: true,
        remark: 'Hat die Kanzlei gebucht',
      },
    ]);
    TestBed.tick();
    const text = get('viewer-transaction').textContent;
    expect(text).toContain('Schon woanders gebucht.');
    expect(text).toContain('Hat die Kanzlei gebucht');
    expect(text).not.toContain('Noch offen');
  });

  it('am Handy behauptet das Fenster nicht, ein Umsatz fehle, solange die Liste noch lädt', async () => {
    const { http, events } = connect('work', [], true);
    events.send({ type: 'changed', what: ['transactions'] });
    await TestBed.inject(Viewer).open({ kind: 'transaction', id: 'u9', label: 'Burgbank' });
    TestBed.tick();
    expect(document.body.textContent).not.toContain('nicht mehr vor mir');
    http.expectOne('/api/transactions').flush(null, { status: 502, statusText: '' });
    TestBed.tick();
    expect(find('load-error')?.textContent).toContain('Die Umsätze konnten nicht geladen werden.');
    find('load-error')?.querySelector('button')?.click();
    http.expectOne('/api/transactions').flush([]);
    TestBed.tick();
    expect(document.body.textContent).toContain('nicht mehr vor mir');
  });
});
