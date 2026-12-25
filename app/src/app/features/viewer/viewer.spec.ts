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
});
