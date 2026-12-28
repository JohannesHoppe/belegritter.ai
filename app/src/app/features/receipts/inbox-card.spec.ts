import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { connect, find, get, settle } from '../../testing';
import { InboxCard } from './inbox-card';

const folder = '/Dokumente/Belegritter';

describe('Neue Belege', () => {
  afterEach(() => document.body.replaceChildren());

  it('sagt, wenn der Ordner sich nicht lesen lässt', async () => {
    const { http, events } = connect('work');
    events.send({ type: 'changed', what: ['inbox'] });
    http.expectOne('/api/inbox').flush({}, { status: 500, statusText: '' });
    const fixture = TestBed.createComponent(InboxCard);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    expect(get('load-error').textContent).toContain('Die neuen Belege im Ordner');
  });

  it('legt ausgewählte Dateien in den Ordner und bietet dann das Hochladen an', async () => {
    const { http, events } = connect('work');
    events.send({ type: 'changed', what: ['inbox'] });
    http.expectOne('/api/inbox').flush({ folder, waiting: [] });
    const fixture = TestBed.createComponent(InboxCard);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    expect(get('inbox').textContent).toContain(folder);
    expect(find('job-uploadReceipts')).toBeNull();

    const files = [
      new File(['a'], 'März & Co.pdf'),
      new File(['b'], 'foto.heic'),
      new File(['c'], 'gross.pdf'),
    ];
    void fixture.componentInstance.add({ files, value: 'x' } as unknown as HTMLInputElement);
    const post = (name: string) =>
      vi.waitFor(() =>
        http.expectOne((r) => r.method === 'POST' && r.urlWithParams === `/api/inbox?name=${name}`),
      );
    (await post('M%C3%A4rz%20%26%20Co.pdf')).flush({ folder, waiting: ['März & Co.pdf'] });
    // Eine abgelehnte Datei hält die anderen nicht auf.
    (await post('foto.heic')).flush(
      {
        code: 'file',
        message: 'foto.heic: Lexware nimmt nur PDF, JPG, PNG und E-Rechnungen als XML an.',
      },
      { status: 409, statusText: '' },
    );
    (await post('gross.pdf')).flush(
      { code: 'request', message: 'Die Datei ist größer als 5 MB.' },
      { status: 413, statusText: '' },
    );
    (await vi.waitFor(() => http.expectOne({ method: 'GET', url: '/api/inbox' }))).flush({
      folder,
      waiting: ['März & Co.pdf'],
    });
    await settle(fixture);
    expect(get('inbox-state').textContent).toContain('1 Datei ist noch nicht in Lexware');
    expect(get('inbox-state').textContent).toContain('März & Co.pdf');
    expect(get('inbox-state').textContent).toContain('Unterordner „erledigt“');
    expect(get('inbox-state').textContent).toContain('auch von selbst');
    expect(find('job-uploadReceipts')).not.toBeNull();
    expect(document.body.textContent).toContain('foto.heic: Lexware nimmt nur');
    expect(document.body.textContent).not.toContain('foto.heic: foto.heic');
    expect(document.body.textContent).toContain('gross.pdf: Die Datei ist größer als 5 MB.');
  });

  it('nimmt einen anderen Ordner und sagt, was im bisherigen liegen bleibt', async () => {
    const { http, events } = connect('work');
    events.send({ type: 'changed', what: ['inbox'] });
    http.expectOne('/api/inbox').flush({ folder, waiting: ['a.pdf'], movable: true });
    const fixture = TestBed.createComponent(InboxCard);
    document.body.append(fixture.nativeElement);
    await settle(fixture);
    get('inbox-move').click();
    http
      .expectOne('/api/inbox/folder')
      .flush({ folder: '/Belege/neu', waiting: [], movable: true });
    await settle(fixture);
    expect(document.body.textContent).toContain('1 Datei liegt noch im bisherigen Ordner');
  });
});
