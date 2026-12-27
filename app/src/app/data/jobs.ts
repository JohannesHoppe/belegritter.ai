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
      'Lädt einmalig rund 140 MB aus dem Internet. Danach liest der Belegritter deine Belege nur auf diesem Rechner.',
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
  checkSubscription: {
    name: 'Ich habe bezahlt',
    running: 'Abo wird geprüft',
    description: 'Fragt nach, ob dein Abo bezahlt ist.',
    icon: 'refresh',
    writes: false,
  },
  checkTariff: {
    name: 'Noch einmal prüfen',
    running: 'Lexware-Version wird geprüft',
    description: 'Sieht in Lexware nach, welche Version du gebucht hast.',
    icon: 'refresh',
    writes: false,
  },
  uploadReceipts: {
    name: 'Zu Lexware hochladen',
    running: 'Belege werden hochgeladen',
    description:
      'Bringt die Belege aus deinem Ordner zu Lexware, jeden genau einmal. Danach liegen die Dateien im Unterordner „erledigt“.',
    icon: 'upload',
    writes: true,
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
    description: 'Bucht, was eindeutig ist. Bei Zweifeln fragt der Belegritter dich.',
    icon: 'receipt',
    writes: true,
  },
  fetchFromBank: {
    name: 'Neue von der Bank holen',
    running: 'Die Bank wird abgerufen',
    description:
      'Lässt Lexware neue Umsätze bei deiner Bank abrufen. Eine TAN gibst du selbst im Lexware-Fenster ein.',
    icon: 'refresh',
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
    name: 'Zahlungen zuordnen',
    running: 'Umsätze werden erledigt',
    description:
      'Verknüpft Zahlungen mit ihren Belegen und bucht Privates nach deinen Regeln, wenn es keinen Zweifel gibt.',
    icon: 'link',
    writes: true,
  },
  searchMail: {
    name: 'Im Postfach suchen',
    running: 'Dein Postfach wird durchsucht',
    description:
      'Sucht zu Abbuchungen ohne Beleg die Rechnung in deinen Mails und legt sie in den Belegordner.',
    icon: 'search',
    writes: false,
  },
  searchAmazon: {
    name: 'Bei Amazon suchen',
    running: 'Deine Bestellungen bei Amazon werden durchsucht',
    description:
      'Sucht zu Abbuchungen von Amazon die Rechnung in deinen Bestellungen und legt sie in den Belegordner.',
    icon: 'search',
    writes: false,
  },
  suggestRules: {
    name: 'Vorschläge suchen',
    running: 'Regelvorschläge werden gesucht',
    description:
      'Liest, wie du bisher gebucht hast, und schlägt dir daraus Regeln vor. Ändert nichts.',
    icon: 'search',
    writes: false,
  },
  reviewBookings: {
    name: 'Buchungen abgleichen',
    running: 'Buchungen werden abgeglichen',
    description:
      'Vergleicht, was der Belegritter gebucht hat, mit deinen heutigen Regeln. Was nicht mehr passt, wird zur Rückfrage.',
    icon: 'history',
    writes: true,
  },
  readMonth: {
    name: 'Monat zusammenzählen',
    running: 'Der Monat wird zusammengezählt',
    description: 'Zählt Einnahmen, Ausgaben und Umsatzsteuer eines Monats zusammen. Ändert nichts.',
    icon: 'chart',
    writes: false,
  },
  checkBooks: {
    name: 'Bestand prüfen',
    running: 'Der Bestand wird geprüft',
    description:
      'Sucht doppelte Kontakte und Belege, alte Entwürfe und lange Offenes. Ändert nichts.',
    icon: 'search',
    writes: false,
  },
  exportMonth: {
    name: 'Monat exportieren',
    running: 'Der Monat wird für den Steuerberater exportiert',
    description:
      'Lässt Lexware die Belege eines Monats mit Buchungsvorschlägen als Datei zusammenstellen und lädt sie herunter.',
    icon: 'download',
    writes: true,
  },
  collectBinder: {
    name: 'Mappe anlegen',
    running: 'Die Belegmappe wird angelegt',
    description:
      'Sammelt gebuchte Belege mit einer Übersicht in einem Ordner auf deinem Rechner. Ändert nichts in Lexware.',
    icon: 'download',
    writes: false,
  },
};
