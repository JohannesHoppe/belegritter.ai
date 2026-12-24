import type { Job } from '@protocol';

export interface JobInfo {
  /** Beschriftung des Startknopfs. */
  name: string;
  /** Steht in der Live-Spalte, solange die Aufgabe läuft. */
  running: string;
  description: string;
  icon: string;
  /** Ändert etwas in Lexware und ist deshalb gesperrt, solange nur gelesen werden darf. */
  writes: boolean;
}

export const JOBS: Record<Job, JobInfo> = {
  loadReading: {
    name: 'Texterkennung laden',
    running: 'Texterkennung wird geladen',
    description:
      'Lädt einmalig rund 140 MB aus dem Internet. Danach liest Belegritter deine Belege nur auf diesem Rechner.',
    icon: 'download',
    writes: false,
  },
  signIn: {
    name: 'Bei Lexware anmelden',
    running: 'Anmeldung bei Lexware',
    description: 'Öffnet das Lexware-Fenster. Du meldest dich dort selbst an.',
    icon: 'login',
    writes: false,
  },
  previewReceipts: {
    name: 'Belege prüfen',
    running: 'Belege werden geprüft',
    description: 'Liest neue Belege und zeigt, wie sie gebucht würden. Ändert nichts.',
    icon: 'search',
    writes: false,
  },
  bookReceipts: {
    name: 'Belege buchen',
    running: 'Belege werden gebucht',
    description: 'Bucht, was eindeutig ist. Bei Zweifeln fragt Belegritter dich.',
    icon: 'receipt',
    writes: true,
  },
  readTransactions: {
    name: 'Umsätze holen',
    running: 'Umsätze werden geholt',
    description: 'Liest deine Kontoumsätze und sucht passende Belege. Ändert nichts.',
    icon: 'card',
    writes: false,
  },
  linkTransactions: {
    name: 'Eindeutige verknüpfen',
    running: 'Umsätze werden verknüpft',
    description: 'Verknüpft Zahlungen mit ihren Belegen, wenn es keinen Zweifel gibt.',
    icon: 'link',
    writes: true,
  },
};
