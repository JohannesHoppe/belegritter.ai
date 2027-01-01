/** Erfundene Daten des Beispielbetriebs „Elektro Markus“. */
import type {
  Inbox,
  MailSetup,
  AssistantSetup,
  LogRow,
  Overview,
  QuestionRow,
  ReceiptRow,
  Reports,
  RuleRow,
  SuggestionRow,
  Stage,
  TransactionRow,
} from '../../src/server/protocol.ts';

export type Scene = 'normal' | 'leer' | 'berg';

export interface World {
  stage: Stage;
  signedIn: Overview['signedIn'];
  canRead: boolean;
  receipts: ReceiptRow[];
  questions: QuestionRow[];
  transactions: TransactionRow[];
  inbox: Inbox;
  mail: MailSetup;
  assistant: AssistantSetup;
  reports: Reports;
  rules: RuleRow[];
  suggestions: SuggestionRow[];
  log: LogRow[];
}

const share = (category: string, grossCents: number, taxPercent = 19) => ({
  category,
  grossCents,
  taxPercent,
});

const receipts: ReceiptRow[] = [
  {
    id: 'b1',
    supplier: 'Mustertel Telekom GmbH',
    number: 'TF-20411',
    date: '2026-03-12',
    grossCents: 4760,
    state: 'clear',
    shares: [share('Telekommunikation', 4760)],
    reason:
      'Deine Regel „Rechnungen von Mustertel sind immer Telekommunikation“ passt, und der Betrag ist wie üblich.',
  },
  {
    id: 'b2',
    supplier: 'Steuerbüro Zahlemann',
    number: '2026-131',
    date: '2026-03-10',
    grossCents: 238000,
    state: 'question',
    shares: [share('Buchführungskosten', 238000)],
    reason: 'Der Betrag ist viel höher als sonst.',
  },
  {
    id: 'b3',
    supplier: 'Zunftbedarf Zinnkraut',
    number: 'Z-7731',
    date: '2026-03-09',
    grossCents: 38913,
    state: 'question',
    shares: [share('Werkzeuge', 11900), share('Material/Waren', 27013)],
    reason: 'Auf dem Beleg stehen zwei Arten von Waren.',
  },
  {
    id: 'b4',
    supplier: 'Tankstelle Volltank',
    number: '000512',
    date: '2026-03-06',
    grossCents: 7185,
    state: 'clear',
    shares: [share('Fahrzeugkosten', 7185)],
    reason: 'Deine Regel „Tanken über 30 € ist betrieblich“ passt.',
  },
  {
    id: 'b5',
    supplier: 'Tankstelle Volltank',
    number: '000498',
    date: '2026-03-04',
    grossCents: 1480,
    state: 'question',
    shares: [],
    reason: 'Dazu passt keine Regel.',
  },
  {
    id: 'b6',
    supplier: 'Musterpost Versand',
    number: 'RP-9920',
    date: '2026-03-03',
    grossCents: 1249,
    foreign: '12,49',
    state: 'waiting',
    shares: [],
    reason: 'Der Beleg ist noch nicht gelesen.',
  },
  {
    id: 'b7',
    supplier: 'Falkner Webhosting',
    date: '2026-03-01',
    grossCents: 1190,
    foreign: '11,90',
    state: 'waiting',
    shares: [],
    reason: 'Der Beleg ist noch nicht gelesen.',
  },
  {
    id: 'b8',
    supplier: 'Unbekannter Lieferant',
    state: 'question',
    shares: [],
    reason: 'Der Beleg ist kaum zu lesen.',
  },
  {
    id: 'b9',
    supplier: 'Mustertel Telekom GmbH',
    number: 'TF-19877',
    date: '2026-02-12',
    grossCents: 4760,
    state: 'booked',
    shares: [share('Telekommunikation', 4760)],
    reason: 'Gebucht nach deiner Regel „Rechnungen von Mustertel sind immer Telekommunikation“.',
  },
  {
    id: 'b10',
    supplier: 'Steuerbüro Zahlemann',
    number: '2026-064',
    date: '2026-02-10',
    grossCents: 21420,
    state: 'booked',
    shares: [share('Buchführungskosten', 21420)],
    reason: 'Du hast den Vorschlag bestätigt.',
  },
  {
    id: 'b11',
    supplier: 'Gasthaus Zum Stammtisch',
    number: '88',
    date: '2026-02-07',
    grossCents: 6420,
    state: 'left',
    shares: [],
    reason: 'Darum kümmerst du dich selbst.',
  },
];

const questions: QuestionRow[] = [
  {
    id: 1,
    receipt: 'b2',
    askedAt: '2026-03-12T18:02:00Z',
    supplier: 'Steuerbüro Zahlemann',
    number: '2026-131',
    date: '2026-03-10',
    grossCents: 238000,
    doubts: [
      'Der Betrag ist mehr als das Doppelte der höchsten Rechnung, die du von diesem Lieferanten kennst (214,20 €).',
      'Vielleicht ist es diesmal der Jahresabschluss und nicht die laufende Buchführung.',
    ],
    proposal: [share('Buchführungskosten', 238000)],
  },
  {
    id: 2,
    receipt: 'b3',
    askedAt: '2026-03-12T18:02:20Z',
    supplier: 'Zunftbedarf Zinnkraut',
    number: 'Z-7731',
    date: '2026-03-09',
    grossCents: 38913,
    doubts: ['Auf dem Beleg stehen Werkzeug und Material. Ich habe den Betrag aufgeteilt.'],
    positions: [
      { text: 'Akkuschrauber mit Koffer', grossCents: 11900, taxPercent: 19 },
      { text: 'Dübel, Schrauben und Montagekleber', grossCents: 27013, taxPercent: 19 },
    ],
    proposal: [share('Werkzeuge', 11900), share('Material/Waren', 27013)],
  },
  {
    id: 5,
    receipt: 'b12',
    askedAt: '2026-03-12T18:02:30Z',
    supplier: 'Gasthof Fallgitter',
    number: 'GF-218',
    date: '2026-03-05',
    grossCents: 11900,
    doubts: [
      'Zu einem Geschäftsessen gehören Anlass und Teilnehmer. Auf dem Beleg habe ich nicht beides gefunden.',
    ],
    proposal: [share('Bewirtungskosten (mit Geschäftspartnern)', 11900)],
    needsMeal: true,
  },
  {
    id: 3,
    receipt: 'b5',
    askedAt: '2026-03-12T18:02:41Z',
    supplier: 'Tankstelle Volltank',
    number: '000498',
    date: '2026-03-04',
    grossCents: 1480,
    doubts: [
      'Zu diesem Betrag passt keine deiner Regeln.',
      'Bei dieser Tankstelle hast du bisher nur größere Beträge gebucht.',
    ],
    proposal: [share('Fahrzeugkosten', 1480)],
  },
  {
    id: 4,
    receipt: 'b8',
    askedAt: '2026-03-12T18:03:05Z',
    supplier: 'Unbekannter Lieferant',
    doubts: ['Ich kann auf diesem Beleg weder den Lieferanten noch den Betrag lesen.'],
    maySend: true,
  },
];

const tx = (
  id: string,
  date: string,
  name: string,
  purpose: string,
  cents: number,
  state: TransactionRow['state'],
  match?: TransactionRow['match'],
): TransactionRow => ({
  id,
  account: 'Musterbank Geschäftskonto',
  date,
  name,
  purpose,
  cents,
  state,
  ...(match && { match }),
});

const transactions: TransactionRow[] = [
  tx('u1', '2026-03-14', 'Mustertel Telekom GmbH', 'Rechnung TF-20411', -4760, 'suggested', {
    sure: true,
    message: 'Mustertel Telekom GmbH, TF-20411: Nummer und Betrag stimmen überein.',
    show: [{ kind: 'document', id: 'b1', label: 'Mustertel Telekom GmbH, Nr. TF-20411' }],
  }),
  tx('u2', '2026-03-13', 'Familie Mustermann', 'RE-1042 Danke!', 119000, 'suggested', {
    sure: true,
    message: 'Deine Rechnung RE-1042: Nummer und Betrag stimmen überein.',
  }),
  tx('u3', '2026-03-11', 'Kartenzahlung', 'ZINNKRAUT SAGT DANKE', -38913, 'suggested', {
    sure: false,
    message: 'Vielleicht Zunftbedarf Zinnkraut, Z-7731. Der Betrag stimmt, eine Nummer fehlt.',
  }),
  {
    ...tx('u4', '2026-03-10', 'Musterbank', 'Kontoführung Februar', -990, 'open', {
      sure: false,
      message: 'Zu „Musterbank“ über 9,90 € gibt es keinen offenen Beleg.',
    }),
    missing: true,
    mayBePrivate: true,
  },
  {
    ...tx('u10', '2026-03-10', 'PayPal Europe', 'Auszahlung PayPal', 11785, 'open', {
      sure: false,
      message:
        'Auszahlung von PayPal auf dein Konto: Das Gegenstück über -117,85 € steht am 09.03.2026 auf „PayPal“. Stimmt das?',
    }),
    confirm: 'transit',
  },
  {
    ...tx('u11', '2026-03-09', 'Mühle Grünwald', 'Anzahlung RE-1044', 50000, 'open', {
      sure: false,
      message:
        'Bezahlt einen Teil von Rechnung RE-1044 an Mühle Grünwald: 500,00 € von 1.785,00 €. Danach sind noch 1.285,00 € offen.',
    }),
    confirm: 'partial',
  },
  {
    ...tx('u8', '2026-03-09', 'Kino Flimmerkiste', 'Kartenzahlung', -1850, 'open', {
      sure: false,
      message: 'Nach deiner Regel „Kino ist immer privat“ ist das privat. Stimmt das?',
    }),
    confirm: 'private',
  },
  tx('u5', '2026-03-06', 'Tankstelle Volltank', 'Kartenzahlung 06.03.', -7185, 'suggested', {
    sure: true,
    message: 'Tankstelle Volltank vom 06.03.2026: Tag und Betrag stimmen überein.',
  }),
  {
    ...tx('u9', '2026-03-05', 'Tankstelle Feierabend', 'Kartenzahlung 05.03.', -10000, 'partial', {
      sure: false,
      message: 'Zu „Tankstelle Feierabend“ über 85,00 € gibt es keinen offenen Beleg.',
    }),
    openCents: -8500,
    missing: true,
    mail: 'Im Postfach kommen infrage: Quittung.pdf. Sicher bin ich mir nicht.',
  },
  tx('u6', '2026-02-14', 'Mustertel Telekom GmbH', 'Rechnung TF-19877', -4760, 'assigned', {
    sure: true,
    message: 'Mustertel Telekom GmbH, TF-19877',
  }),
  tx('u7', '2026-02-12', 'Steuerbüro Zahlemann', 'Rg. 2026-064', -21420, 'assigned', {
    sure: true,
    message: 'Steuerbüro Zahlemann, 2026-064',
  }),
];

const rules: RuleRow[] = [
  {
    id: 1,
    text: 'Rechnungen von Mustertel sind immer Telekommunikation',
    meaning: 'Belege von „Mustertel“ buche ich auf Telekommunikation.',
    autonomous: true,
  },
  {
    id: 2,
    text: 'Tanken über 30 € ist betrieblich',
    meaning: 'Belege von „Tankstelle“ ab 30,00 € buche ich auf Fahrzeugkosten.',
    autonomous: false,
  },
  {
    id: 3,
    text: 'Das Steuerbüro ist Buchführung, außer die Rechnung ist sehr groß',
    meaning: 'Belege von „Steuerbüro Zahlemann“ bis 500,00 € buche ich auf Buchführungskosten.',
    autonomous: false,
  },
  {
    id: 4,
    text: 'Bei Zinnkraut immer nachfragen',
    meaning: 'Belege von „Zinnkraut“ lege ich dir immer vor.',
  },
];

const suggestions: SuggestionRow[] = [
  {
    id: 50,
    source: 'books',
    text: 'Rechnungen von Musterpost sind immer Porto.',
    meaning: 'Belege von „Musterpost“ bekommen die Kategorie „Porto“.',
    why: '9 Belege sind so gebucht.',
    deviating: ['Musterpost Versand, Nr. RP-311, 48,00 €, Bürobedarf'],
  },
  {
    id: 3,
    source: 'catalog',
    text: 'Briefmarken und Pakete sind Porto.',
    meaning: 'Belege mit „Briefmarke“ oder „Paket“ in der Position bekommen die Kategorie „Porto“.',
    why: 'So buchen es die meisten Betriebe.',
    deviating: [],
  },
];

const log: LogRow[] = [
  {
    id: 5,
    at: '2026-02-14T17:41:00Z',
    subject: 'Falkner Webhosting, 01.02.2026, 11,90 €',
    change: 'ohne Kategorie → Internetkosten 11,90 €',
    reason: 'Alle Angaben gelesen, keine Auffälligkeit.',
    rules: ['Falkner ist Webhosting.'],
    outcome: 'unclear',
    ask: true,
    by: 'rule',
    detail: 'Das Fenster ging zu, bevor ich nachsehen konnte. Schau bitte in Lexware nach.',
  },
  {
    id: 4,
    at: '2026-02-14T17:40:00Z',
    subject: 'Umsatz vom 14.02.2026, −47,60 €',
    change: 'offen → verknüpft mit TF-19877',
    reason: 'Nummer und Betrag stimmen überein.',
    outcome: 'done',
    by: 'rule',
  },
  {
    id: 3,
    at: '2026-02-12T18:12:00Z',
    subject: 'Mustertel Telekom GmbH, 12.02.2026, 47,60 €',
    change: 'Sonstiges 47,60 € → Telekommunikation 47,60 €',
    current: true,
    reason: 'Alle Angaben gelesen, keine Auffälligkeit.',
    rules: ['Rechnungen von Mustertel sind immer Telekommunikation.'],
    outcome: 'done',
    by: 'rule',
  },
  {
    id: 2,
    at: '2026-02-10T18:05:00Z',
    subject: 'Steuerbüro Zahlemann, 10.02.2026, 214,20 €',
    change: 'ohne Kategorie → Buchführungskosten 214,20 €',
    current: true,
    reason: 'Du hast den Vorschlag bestätigt.',
    outcome: 'done',
    by: 'user',
  },
  {
    id: 1,
    at: '2026-02-10T18:01:00Z',
    subject: 'Musterpost Versand, 03.02.2026, 12,49 €',
    change: 'ohne Kategorie → Porto 12,49 €',
    reason: 'Alle Angaben gelesen, keine Auffälligkeit.',
    rules: ['Musterpost ist Porto.'],
    outcome: 'failed',
    by: 'rule',
    detail: 'Lexware war abgemeldet. Der Beleg ist unverändert.',
  },
];

export function createWorld(stage: Stage, scene: Scene): World {
  const world: World = structuredClone({
    stage,
    signedIn: stage === 'practice' ? 'unknown' : false,
    canRead: stage !== 'read',
    receipts,
    questions,
    transactions,
    inbox: {
      folder: '/Benutzer/elektro-markus/Dokumente/Belegritter',
      movable: true,
      waiting: ['Mustertel März.pdf', 'Tankstelle.jpg'],
    },
    mail: { state: 'on' },
    assistant: { state: 'off' },
    reports: {
      invoices: [
        {
          id: 'r1',
          customer: 'Wassermühle Grabenrand',
          number: 'RE-1029',
          due: '2026-01-31',
          openCents: 48000,
          grossCents: 96000,
          daysOverdue: 43,
          reminder: 'possible',
        },
        {
          id: 'r2',
          customer: 'Familie Mustermann',
          number: 'RE-1044',
          due: '2026-03-28',
          openCents: 23800,
          grossCents: 23800,
          daysOverdue: 0,
        },
      ],
      months: ['2026-03', '2026-02', '2026-01'],
      outlook: {
        read: true,
        money: { cents: 612040, day: '2026-03-15' },
        until: '2026-05-31',
        next: 'Hausverwaltung Treppenhaus',
        paid: { cents: 23800, until: '2026-06-09' },
        costs: [
          { name: 'Hausverwaltung Treppenhaus', cents: 85000, every: 1, next: '2026-04-01' },
          { name: 'Musterversicherung AG', cents: 41260, every: 3, next: '2026-04-01' },
          {
            name: 'Stadtwerke Musterstadt',
            cents: 14300,
            varies: true,
            every: 1,
            next: '2026-04-15',
          },
          { name: 'Mustertel GmbH', cents: 3995, every: 1, next: '2026-03-28' },
          { name: 'Musterhost', cents: 7188, every: 12, next: '2026-11-10' },
        ],
        monthlyCents: 117647,
        otherCents: 94000,
        dueCents: 64350,
      },
    },
    rules,
    suggestions,
    log,
  });
  if (scene === 'leer')
    Object.assign(world, {
      receipts: [],
      questions: [],
      transactions: [],
      inbox: {
        folder: '/Benutzer/elektro-markus/Dokumente/Belegritter',
        movable: true,
        waiting: [],
      },
      mail: { state: 'off' },
      reports: {
        invoices: [],
        months: [],
        outlook: { read: false, costs: [], monthlyCents: 0, otherCents: 0, dueCents: 0 },
      },
      rules: [],
      suggestions: [],
      log: [],
    });
  if (scene === 'berg') {
    world.receipts.push(
      ...Array.from({ length: 96 }, (_, i): ReceiptRow => ({
        id: `z${i}`,
        supplier: `Zettelkrämer ${i + 1}`,
        date: '2026-01-15',
        grossCents: 1000 + i * 37,
        state: 'waiting',
        shares: [],
        reason: 'Der Beleg ist noch nicht gelesen.',
      })),
    );
  }
  return world;
}

/** Belege mit offener Frage zählen nur bei den Fragen, damit nichts doppelt wartet. */
export function overviewOf(w: World): Overview {
  const count = <T>(rows: T[], test: (row: T) => boolean) => rows.filter(test).length;
  return {
    stage: w.stage,
    companyName: 'Elektro Markus',
    signedIn: w.signedIn,
    transactionsRead: true,
    toPay: {
      count: 2,
      cents: 109051,
      names: ['Holzhandel Eichhain, EH-771: 702,10 €', 'Zunftbedarf Zinnkraut, Z-7731: 388,41 €'],
      rests: ['Farbmühle Großhandel GmbH, FM-2261: 22,40 €'],
      untraced: [],
    },
    canRead: w.canRead,
    open: {
      receipts: count(w.receipts, (r) => r.state === 'waiting' || r.state === 'clear'),
      questions: w.questions.length,
      transactions: count(w.transactions, (t) => t.state !== 'assigned'),
      left: count(w.receipts, (r) => r.state === 'left'),
    },
    done: {
      receipts: count(w.receipts, (r) => r.state === 'booked'),
      transactions: count(w.transactions, (t) => t.state === 'assigned'),
    },
    late: {
      rows: [
        {
          id: 'l1',
          tax: true,
          what: 'Umsatzsteuer',
          text: '612,30 €, fällig war der 10.12.2026 (Finanzamt Musterstadt)',
        },
        {
          id: 'rate:income:2026-12-10',
          tax: true,
          what: 'Einkommensteuer',
          text: '1.840,00 €, fällig war der 10.12.2026 (Vorauszahlung)',
        },
        {
          id: 'regel:9',
          tax: false,
          what: 'Vermieter Beispiel',
          text: 'Betrag unbekannt, fällig war der 03.12.2026',
        },
        {
          id: 'l2',
          tax: false,
          what: 'Holzhandel Beispiel',
          text: '312,40 €, fällig war der 28.11.2026 (R-1042)',
        },
      ],
      more: { count: 4, cents: 96_250 },
    },
    paidTwice: [],
    missing: w.transactions.length
      ? [
          {
            id: 9,
            overdue: true,
            late: true,
            message:
              'Keine Zahlung an Finanzamt gefunden, fällig war sie am 10.03.2026. Der jüngste Umsatz, den ich kenne, ist vom 14.03.2026.',
          },
        ]
      : [],
  };
}
