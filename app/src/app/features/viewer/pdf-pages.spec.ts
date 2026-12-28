import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OPEN_PDF, PdfPages } from './pdf-pages';

describe('Seiten eines PDFs', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('zeichnet nur, was in der Nähe ist, und gibt Entferntes wieder frei', async () => {
    let tell: (entries: object[]) => void = () => {};
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(look: typeof tell) {
          tell = look;
        }
        observe(): void {}
        disconnect(): void {}
      },
    );
    const drawn: number[] = [];
    const cancel = vi.fn();
    const pdf = {
      numPages: 60,
      getPage: async (number: number) => ({
        getViewport: ({ scale }: { scale: number }) => ({
          width: 600 * scale,
          height: 800 * scale,
        }),
        render: () => {
          drawn.push(number);
          return { promise: Promise.resolve(), cancel };
        },
        cleanup: () => {},
      }),
    };
    const open = async () => ({ promise: Promise.resolve(pdf), destroy: async () => {} });
    TestBed.configureTestingModule({ providers: [{ provide: OPEN_PDF, useValue: open }] });
    const fixture = TestBed.createComponent(PdfPages);
    fixture.componentRef.setInput('file', new Blob(['x']));
    fixture.componentRef.setInput('label', 'Turmfunk');
    fixture.detectChanges();
    const sheets = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll('canvas')];
    await vi.waitFor(() => expect(sheets()).toHaveLength(60));
    expect(drawn).toEqual([]);
    const second = sheets()[1];
    tell([{ target: second, isIntersecting: true }]);
    tell([{ target: second, isIntersecting: true }]);
    expect(drawn).toEqual([2]);
    expect(second?.width).toBeGreaterThan(0);
    tell([{ target: second, isIntersecting: false }]);
    expect(second?.width).toBe(0);
    expect(cancel).toHaveBeenCalledOnce();
    expect(second?.style.aspectRatio).toContain('/');
    tell([{ target: second, isIntersecting: true }]);
    expect(drawn).toEqual([2, 2]);
  });
});
