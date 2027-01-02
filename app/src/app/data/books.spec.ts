import { Component, inject, Injector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { connect } from '../testing';
import { Books } from './books';

@Component({ template: '' })
class LogLike {
  constructor() {
    inject(Books).needs('log');
  }
}

describe('Laden am Handy', () => {
  it('holt eine lange Liste erst, wenn eine Fläche sie zeigt, und danach nur, solange sie offen ist', () => {
    const { http, events, books } = connect('work', [], true);
    events.send({ type: 'changed', what: ['log', 'receipts'] });
    http.expectNone('/api/log');

    const page = TestBed.createComponent(LogLike);
    http.expectOne('/api/log').flush([]);
    http.expectNone('/api/receipts');
    expect(books.log.loading()).toBe(false);
    events.send({ type: 'changed', what: ['log'] });
    http.expectOne('/api/log').flush([]);

    page.destroy();
    events.send({ type: 'changed', what: ['log'] });
    http.expectNone('/api/log');
    TestBed.createComponent(LogLike);
    // Bis das Neue da ist, hieße die leere alte Liste sonst „Alles gebucht.“.
    expect(books.log.loading()).toBe(true);
    http.expectOne('/api/log').flush([]);
    expect(books.log.loading()).toBe(false);
    http.verify();
  });

  it('lädt beim nächsten Öffnen nur, was sich geändert hat oder nicht ankam', () => {
    const { http } = connect('work', [], true);
    TestBed.createComponent(LogLike).destroy();
    http.expectOne('/api/log').flush(null, { status: 502, statusText: '' });
    const { log } = TestBed.inject(Books);
    expect(log.failed()).toBe(true);
    TestBed.createComponent(LogLike).destroy();
    expect([log.failed(), log.loading()]).toEqual([false, true]);
    http.expectOne('/api/log').flush([]);
    TestBed.createComponent(LogLike);
    http.verify();
  });

  it('am Rechner ist alles schon da', () => {
    const { http, events, books } = connect('work');
    events.send({ type: 'changed', what: ['log'] });
    http.expectOne('/api/log').flush([]);
    runInInjectionContext(TestBed.inject(Injector), () => books.needs('log'));
    http.verify();
  });
});
