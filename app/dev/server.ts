/**
 * Gespielter Server für Entwicklung und Tests: erfüllt `src/server/protocol.ts` mit erfundenen Daten
 * und liefert die gebaute Oberfläche mit derselben Content-Security-Policy aus wie der echte.
 *
 * Einstellungen über die Umgebung: `PORT` (4311, dorthin zeigt `proxy.conf.json`), `STUFE` (practice, read, work), `LAGE`
 * (normal, leer, berg), `ZUGANG` (ready, missing, failed; ein Schlüssel mit „falsch“ darin wird abgelehnt) und `TEMPO` (Millisekunden je Schritt, 1400).
 */
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  Activity,
  AiChoices,
  AiCompany,
  AiProvider,
  ApiError,
  DocumentView,
  ChatMessage,
  FollowUpRow,
  NoteRow,
  PaypalPreview,
  PaypalResult,
  QuestionRow,
  ReadAgain,
  Job,
  LiveEvent,
  Idea,
  SalesPreview,
  Setup,
  Stage,
  Step,
  NewBusiness,
  NewTaxes,
  TaxInfo,
} from '../../src/server/protocol.ts';
import { samplePdf } from './paper.ts';
import { createWorld, overviewOf, type Scene } from './data.ts';

const company = (
  id: Exclude<AiProvider, 'local'>,
  name: string,
  place: string,
  ...models: [id: string, name: string][]
): AiCompany => ({
  id,
  name,
  place,
  country: place.endsWith('USA') ? 'us' : place.endsWith('Frankreich') ? 'fr' : 'de',
  data: 'Trainiert nach eigenen Angaben nicht mit deinem Gespräch.',
  contract: `https://${id}.example/vertrag`,
  way: [
    {
      page: 'Schlüssel',
      url: `https://${id}.example/schluessel`,
      text: 'Leg dort einen Schlüssel an und kopier ihn.',
    },
  ],
  models: models.map(([id, name]) => ({ id, name })),
});
const usualPrompt = `Du bist der Belegritter, der Assistent eines kleinen Betriebs.

So arbeitest du:
${Array.from({ length: 24 }, (_, i) => `- Erfundene Anweisung ${i + 1}, damit das Feld so voll ist wie das echte.`).join('\n')}`;
let prompt = usualPrompt;
let taxes: TaxInfo = {
  papers: [],
  year: '2026',
  days: {
    '2026': {
      income: ['2026-03-10', '2026-06-10', '2026-09-10', '2026-12-10'],
      trade: ['2026-02-16', '2026-05-15', '2026-08-17', '2026-11-16'],
    },
    '2027': {
      income: ['2027-03-10', '2027-06-10', '2027-09-10', '2027-12-10'],
      trade: ['2027-02-15', '2027-05-18', '2027-08-16', '2027-11-15'],
    },
  },
  rates: [
    { tax: 'income', day: '2026-03-10', cents: 184_000, state: 'paid' },
    { tax: 'income', day: '2026-06-10', cents: 184_000, state: 'late' },
    { tax: 'income', day: '2026-09-10', cents: 184_000, state: 'open' },
    { tax: 'income', day: '2026-12-10', cents: 184_000, state: 'open' },
  ],
  guess: 'advisor',
  company: false,
  trade: true,
  vat: true,
};
let business: NewBusiness = { trades: [], text: '' };
const businessChoices = [
  { id: 'handwerk', name: 'Handwerk' },
  { id: 'gastronomie', name: 'Gastronomie' },
  { id: 'friseur', name: 'Friseur und Kosmetik' },
  { id: 'laden', name: 'Laden' },
  { id: 'kurse', name: 'Kurse und Training' },
];
const choices: AiChoices = {
  cloud: [
    company('openai', 'OpenAI', 'in den USA', ['gpt-6.2-sol', 'GPT-6.2 Sol']),
    company(
      'anthropic',
      'Anthropic',
      'in den USA',
      ['claude-sonnet-5-6', 'Claude Sonnet 5.6'],
      ['claude-opus-5-6', 'Claude Opus 5.6'],
    ),
    company('google', 'Google', 'in den USA', ['gemini-helium', 'Gemini Helium']),
    company('mistral', 'Mistral', 'in Frankreich', ['mistral-large-latest', 'Mistral Large']),
    company('scaleway', 'Scaleway', 'in Frankreich', ['glm-5.3', 'GLM 5.3']),
  ],
  local: [],
};
const PORT = Number(process.env['PORT'] ?? 4311);
const PACE = Number(process.env['TEMPO'] ?? 1400);
const world = createWorld(
  (process.env['STUFE'] ?? 'practice') as Stage,
  (process.env['LAGE'] ?? 'normal') as Scene,
);

let setup: Setup = { state: (process.env['ZUGANG'] ?? 'ready') as Setup['state'] };
if (setup.state === 'missing') world.assistant = { state: 'off' };
if (setup.state === 'failed')
  setup.message =
    'Ich erreiche Lexware gerade nicht. Prüfe deine Internetverbindung und versuch es noch einmal.';

const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; media-src 'self'; connect-src 'self'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'";
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.vtt': 'text/vtt; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};
const DIST = fileURLToPath(new URL('../dist/browser/', import.meta.url));

class Refusal extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const clients = new Set<ServerResponse>();
const activity: Activity = { works: [], steps: [], browserOpen: false };
let lastFrame: LiveEvent | null = null;
let nextStep = 1;
let nextRule = 100;

const write = (client: ServerResponse, event: LiveEvent) =>
  client.write(`data: ${JSON.stringify(event)}\n\n`);
const send = (event: LiveEvent) => clients.forEach((client) => write(client, event));
let thinking = false;
let resumed = () => {};
/** Zeigt, wie Aufgaben nebeneinander und hintereinander aussehen. */
const sendActivity = () => {
  const { running } = activity;
  const since = running?.startedAt ?? new Date().toISOString();
  activity.works = [
    ...(running
      ? [
          { id: 1, by: 'code', job: running.job, state: 'running', since } as const,
          {
            id: 2,
            by: 'code',
            job: 'answer',
            title: 'Zahlungserinnerung an Feierabend Bau',
            state: 'queued',
            since,
          } as const,
        ]
      : []),
    ...(thinking
      ? [
          {
            id: 3,
            by: 'agent',
            title: 'Denkt nach',
            model: 'GPT-6.2 Sol',
            state: 'running',
            since,
          } as const,
        ]
      : []),
  ];
  send({ type: 'activity', activity });
};
const changed = (...what: Extract<LiveEvent, { type: 'changed' }>['what']) =>
  send({ type: 'changed', what });

async function showFrame(name: string): Promise<void> {
  const jpeg = await readFile(new URL(`./frames/${name}.jpg`, import.meta.url), 'base64');
  lastFrame = { type: 'frame', jpeg, width: 1280, height: 800 };
  send(lastFrame);
}

const IDEAS: Idea[] = [
  { press: 'openQuestions', text: 'Was liegt an?' },
  { press: 'openInvoices', text: 'Wer schuldet mir Geld?' },
  { press: 'readMonth', text: 'Wie lief der letzte Monat?' },
];
/** Der heutige Tag am Ort, im Format JJJJ-MM-TT. */
const TODAY = new Date().toLocaleDateString('sv-SE');
const PREVIEW: SalesPreview = {
  draft: 'entwurf',
  kind: 'invoice',
  customer: 'Feierabend Bau GmbH',
  items: [
    {
      name: 'Beratung',
      quantity: 3,
      unit: 'Stunde',
      unitCents: 9500,
      cents: 25650,
      discountPercent: 10,
    },
    { name: 'Anfahrt', quantity: 1, unit: 'pauschal', unitCents: 2500, cents: 2500 },
  ],
  prices: 'net',
  taxes: [{ percent: 19, cents: 4969 }],
  discount: { cents: 2000 },
  netCents: 26150,
  taxCents: 4969,
  grossCents: 31119,
  date: TODAY,
  serviceDay: TODAY,
};
const chat: ChatMessage[] = [];
let followUps: FollowUpRow[] = [
  { id: 1, day: '2027-01-02', text: 'Mustertel nach der fehlenden Rechnung fragen' },
];
let notes: NoteRow[] = [
  { id: 2, at: '2026-12-22T09:12:00Z', text: 'Der Steuerberater will alles bis zum 10. haben' },
  { id: 1, at: '2026-12-18T16:40:00Z', text: 'Druckerei Muster zahlt immer bar' },
];
const tell = (message: Omit<ChatMessage, 'id' | 'at'>) => {
  chat.push({ ...message, id: chat.length + 1, at: new Date().toISOString() });
  changed('chat');
};

/** Antwortet auf Stichworte. Alles Übrige ist unverständlich. */
async function reply(text: string): Promise<void> {
  thinking = true;
  sendActivity();
  changed('chat');
  await sleep(PACE);
  thinking = false;
  sendActivity();
  if (/zeig/i.test(text)) {
    const what = { kind: 'document', id: 'r0', label: 'Feierabend Bau GmbH, Nr. RE-1007' } as const;
    tell({ by: 'ritter', text: 'Hier ist der Beleg:', show: [what] });
    send({ type: 'show', what });
  } else if (/schick/i.test(text))
    tell({
      by: 'ritter',
      text: 'Soll ich diese Rechnung an Feierabend Bau GmbH über 952,00 € jetzt per E-Mail verschicken? Das ist noch ein Entwurf. Lexware schließt ihn mit dem Verschicken ab, danach lässt er sich nicht mehr einfach ändern.',
      items: [
        'An: buero@zugbruecke.example',
        'Betreff: Rechnung RE-1007 von Elektro Markus',
        'Text: Sehr geehrte Damen und Herren,\n\nim Anhang finden Sie Ihre Rechnung RE-1007 vom 02.03.2026.\n\nMit freundlichen Grüßen',
        'Anhang: Rechnung_RE-1007.pdf',
      ],
      show: [{ kind: 'document', id: 'r0', label: 'Feierabend Bau GmbH, Nr. RE-1007' }],
      state: 'waiting',
      yes: 'Jetzt verschicken',
    });
  else if (/liegt an/i.test(text))
    tell({
      by: 'ritter',
      text: 'Das ist offen:',
      items: ['3 Rückfragen warten auf deine Antwort.', '4 Belege sind noch nicht gebucht.'],
      page: 'questions',
    });
  else if (/schuldet/i.test(text))
    tell({
      by: 'ritter',
      text: '2 Rechnungen sind offen, zusammen 1.309,00 €.',
      items: [
        'Feierabend Bau GmbH, RE-1007: 952,00 €, seit 12 Tagen überfällig',
        'Gasthof Stammtisch, RE-1009: 357,00 €, fällig am 14.03.2026',
      ],
      page: 'reports',
    });
  else if (/entwurf/i.test(text))
    tell({
      by: 'ritter',
      text: 'Hier ist der Entwurf:',
      show: [{ kind: 'document', id: 'r9', label: 'Feierabend Bau GmbH, 453,87 €' }],
    });
  else if (/buch/i.test(text))
    tell({
      by: 'ritter',
      text: 'Soll ich die neuen Belege buchen? Was ich schon sicher kenne, buche ich gleich. Den Rest zeige ich dir vorher mit der Kategorie.',
      state: 'waiting',
      yes: 'Belege buchen',
    });
  else if (/rechnung/i.test(text))
    tell({
      by: 'ritter',
      text: 'Soll ich diese Rechnung an Feierabend Bau GmbH entwerfen? Prüfen und ändern kannst du den Entwurf in Lexware, verschicken kann ich ihn danach für dich.',
      state: 'waiting',
      yes: 'Entwurf anlegen',
      sales: PREVIEW,
    });
  else
    tell({
      by: 'ritter',
      text: 'Das kann ich noch nicht, oder ich habe dich nicht verstanden. Das hier geht:',
      items: IDEAS.map((i) => i.text),
    });
}

type Scripted = [Step['channel'], string, frame?: string, effect?: () => void];

const scripts: Record<Job, (receipt?: string) => Scripted[]> = {
  loadReading: () => [
    ['local', 'Ich lade die Texterkennung, Teil 1 von 2.'],
    [
      'local',
      'Ich lade die Texterkennung, Teil 2 von 2.',
      undefined,
      () => ((world.canRead = true), changed('overview')),
    ],
  ],
  signIn: () => [
    ['browser', 'Öffnet das Lexware-Fenster', 'anmelden'],
    ['browser', 'Wartet, bis du dich angemeldet hast', 'anmelden'],
    [
      'browser',
      'Du bist angemeldet',
      'belege',
      () => ((world.signedIn = true), changed('overview')),
    ],
  ],
  checkTariff: () => [['browser', 'Ich sehe in Lexware nach deinem Tarif.', 'belege']],
  checkSubscription: () => [['local', 'Ich frage nach, ob dein Abo noch läuft.']],
  uploadReceipts: () =>
    world.inbox.waiting.map((name): Scripted => [
      'api',
      `Lädt ${name} zu Lexware hoch`,
      undefined,
      () => {
        world.inbox.waiting = world.inbox.waiting.filter((w) => w !== name);
        changed('inbox');
      },
    ]),
  fetchFromBank: () => [
    ['browser', 'Ich lasse Lexware neue Umsätze bei deiner Bank abrufen.', 'belege'],
    ['local', 'Es gibt keine neuen Umsätze.'],
  ],
  searchMail: () => [
    ['local', 'Ich suche in deinem Postfach nach 2 fehlenden Belegen.'],
    ['local', 'Im Postfach war kein eindeutig passender Beleg.'],
  ],
  searchAmazon: () => [
    ['browser', 'Ich suche bei Amazon nach einem fehlenden Beleg.', 'belege'],
    ['local', 'Bei Amazon war kein eindeutig passender Beleg.'],
  ],
  readMonth: () => [
    ['api', 'Ich lese die Liste der Belege.'],
    [
      'api',
      'Ich sehe mir einen Beleg an.',
      undefined,
      () => {
        world.reports.month = {
          month: '2026-02',
          income: { count: 9, grossCents: 892500, taxCents: 142500 },
          expenses: { count: 14, grossCents: 238000, taxCents: 38000 },
          vatCents: 104500,
          profitCents: 550000,
          ignored: { unchecked: 2, draft: 1, voided: 0 },
          todos: [
            {
              kind: 'unchecked',
              message: '2 Belege sind noch nicht gebucht und fehlen in den Zahlen.',
              items: ['Mustertel Telekom GmbH, TT-2002', 'Tankstelle Feierabend, 4711'],
            },
            {
              kind: 'draft',
              message: '1 eigene Rechnung liegt in Lexware noch als Entwurf.',
              items: ['Gasthof Stammtisch'],
            },
            {
              kind: 'open',
              message: '5 Umsätze haben noch keinen Beleg und keine Kategorie.',
              items: [
                'Kistenwerk Eichenhain, 16.02.2026',
                'Kino Flimmerkiste, 18.02.2026',
                'Steuerbüro Zahlemann, 20.02.2026',
                'Bäckerei Mühlrad, 21.02.2026',
                'Parkhaus Marktplatz, 22.02.2026',
              ],
            },
            {
              kind: 'missing',
              message:
                'Von diesem Lieferanten kam zuletzt jeden Monat eine Rechnung, in diesem Monat keine.',
              items: ['Spielfeld Cloud GmbH'],
            },
          ],
        };
        changed('reports');
      },
    ],
  ],
  exportMonth: () => [
    [
      'browser',
      'Ich lasse Lexware den Monat zusammenstellen und lade die Datei herunter.',
      'belege',
    ],
    ['local', 'Fertig. 12 Belege liegen in der Datei.'],
  ],
  collectBinder: () => [
    ['api', 'Ich lese die Liste der Belege.'],
    [
      'api',
      'Ich lade einen Beleg herunter.',
      undefined,
      () => {
        world.reports.binder = {
          folder: '/Eigene Belege/mappen/Belege 2026-01 bis 2026-02 Bewirtung',
          count: 7,
          expenseCents: 48230,
          withoutFile: ['Gasthof Stammtisch, 2026-118, 14.02.2026'],
          unchecked: 2,
        };
        changed('reports');
      },
    ],
  ],
  checkBooks: () => [
    [
      'api',
      'Ich sehe in den Kontakten nach.',
      undefined,
      () => {
        world.reports.findings = [
          {
            id: 'f1',
            kind: 'contacts',
            message:
              'Vermutlich doppelter Kontakt (gleicher Name): „Musterpost Versand“, „Musterpost Versand GmbH“.',
          },
          {
            id: 'f2',
            kind: 'draft',
            message: 'Entwurf seit 61 Tagen: 119,00 € für Familie Mustermann.',
          },
        ];
        changed('reports');
      },
    ],
  ],
  previewReceipts: () => [
    ['api', 'Holt die Liste der ungeprüften Belege'],
    ['browser', 'Öffnet die Belege in Lexware', 'belege'],
    ['browser', 'Lädt den Beleg von Musterpost Versand', 'beleg'],
    ['local', 'Liest den Text des Belegs'],
    [
      'local',
      'Vergleicht mit deinen Regeln',
      undefined,
      () => {
        for (const r of world.receipts) {
          if (r.state !== 'waiting') continue;
          r.state = 'clear';
          r.shares = [{ category: 'Porto', grossCents: r.grossCents ?? 0, taxPercent: 19 }];
          r.reason = 'Eine deiner Regeln passt, und der Betrag ist wie üblich.';
        }
        changed('overview', 'receipts');
      },
    ],
  ],
  bookReceipts: (receipt) => [
    ['browser', 'Öffnet die Belege in Lexware', 'belege'],
    ...world.receipts
      .filter((r) => r.state === 'clear' && (!receipt || r.id === receipt))
      .flatMap((r): Scripted[] => [
        ['browser', `Öffnet den Beleg von ${r.supplier}`, 'formular'],
        ['browser', `Trägt die Kategorie ${r.shares[0]?.category ?? ''} ein`, 'kategorie'],
        [
          'browser',
          'Speichert und sieht nach, ob alles stimmt',
          'gespeichert',
          () => {
            r.state = 'booked';
            note(
              `${r.supplier}, ${r.number ?? 'ohne Nummer'}`,
              r.shares[0]?.category ?? '',
              'rule',
            );
            changed('overview', 'receipts', 'log');
          },
        ],
      ]),
  ],
  readTransactions: () => [
    ['browser', 'Öffnet die Kontoumsätze', 'umsaetze'],
    ['browser', 'Liest die Umsätze der Musterbank', 'umsaetze'],
    ['local', 'Sucht passende Belege', undefined, () => changed('transactions')],
  ],
  suggestRules: () => [
    ['api', 'Liest, wie du bisher gebucht hast'],
    ['local', 'Sucht nach Mustern', undefined, () => changed('suggestions')],
  ],
  reviewBookings: () => [
    ['api', 'Holt die gebuchten Belege'],
    ['local', 'Keine Buchung muss berichtigt werden.'],
  ],
  linkTransactions: () => [
    ['browser', 'Öffnet die Kontoumsätze', 'umsaetze'],
    ...world.transactions
      .filter((t) => t.state !== 'assigned' && t.match?.sure)
      .map((t): Scripted => [
        'browser',
        `Verknüpft die Zahlung von ${t.name}`,
        'umsatz',
        () => {
          t.state = 'assigned';
          note(`Umsatz ${t.name}`, 'verknüpft', 'rule');
          changed('overview', 'transactions', 'log');
        },
      ]),
  ],
};

function note(subject: string, result: string, by: 'rule' | 'user'): void {
  world.log.unshift({
    id: Date.now(),
    at: new Date().toISOString(),
    subject,
    change: `offen → ${result}`,
    reason: by === 'user' ? 'Du hast den Vorschlag bestätigt.' : 'Eindeutig nach deinen Regeln.',
    outcome: 'done',
    by,
  });
}

async function play([channel, text, frame, effect]: Scripted): Promise<void> {
  const step: Step = {
    id: nextStep++,
    at: new Date().toISOString(),
    channel,
    text,
    state: 'running',
    work: { id: 1, by: 'code', job: activity.running?.job ?? 'answer' },
  };
  activity.steps = [...activity.steps, step].slice(-30);
  if (frame) activity.browserOpen = true;
  sendActivity();
  if (frame) await showFrame(frame);
  await sleep(PACE);
  effect?.();
  step.state = 'done';
  sendActivity();
}

async function run(job: Job, receipt?: string): Promise<void> {
  activity.steps = [];
  activity.running = { job, startedAt: new Date().toISOString(), stopping: false };
  sendActivity();
  for (const step of scripts[job](receipt)) {
    if (activity.paused) await new Promise<void>((resolve) => (resumed = resolve));
    if (activity.running.stopping) break;
    await play(step);
  }
  delete activity.running;
  activity.browserOpen = false;
  sendActivity();
  changed('overview');
}

async function answer(id: number, choice: unknown): Promise<void> {
  if (activity.running)
    throw new Refusal(409, 'busy', 'Es läuft schon etwas. Warte, bis es fertig ist.');
  const question = world.questions.find((q) => q.id === id);
  if (!question) throw new Refusal(409, 'answered', 'Diese Frage ist schon erledigt.');
  if (choice === 'book' && world.stage === 'read')
    throw new Refusal(409, 'readOnly', 'Der Belegritter sieht hier nur an.');
  activity.running = { job: 'answer', startedAt: new Date().toISOString(), stopping: false };
  sendActivity();
  const receipt = world.receipts.find(
    (r) => r.supplier === question.supplier && r.number === question.number,
  );
  if (choice === 'book') {
    await play(['browser', `Bucht den Beleg von ${question.supplier}`, 'kategorie']);
    await play(['browser', 'Sieht nach, ob alles stimmt', 'gespeichert']);
    note(question.supplier, question.proposal?.[0]?.category ?? '', 'user');
  }
  if (receipt) receipt.state = choice === 'book' ? 'booked' : 'left';
  world.questions = world.questions.filter((q) => q.id !== id);
  delete activity.running;
  activity.browserOpen = false;
  sendActivity();
  changed('overview', 'questions', 'receipts', 'log');
}

async function readAgain(id: number): Promise<ReadAgain> {
  const question = world.questions.find((q) => q.id === id);
  if (!question) throw new Refusal(409, 'answered', 'Diese Frage ist schon erledigt.');
  activity.running = { job: 'answer', startedAt: new Date().toISOString(), stopping: false };
  sendActivity();
  await play(['cloud', 'GPT-6.2 Sol bei OpenAI liest den Beleg.']);
  const read: QuestionRow = {
    id: id + 100,
    receipt: question.receipt,
    askedAt: question.askedAt,
    supplier: 'Gasthof Stammtisch',
    number: '4711',
    date: '2026-03-02',
    grossCents: 2380,
    doubts: ['Diese Angaben hat GPT-6.2 Sol abgelesen. Vergleich sie bitte mit dem Beleg.'],
    proposal: [{ category: 'Bewirtungskosten', grossCents: 2380, taxPercent: 19 }],
  };
  world.questions = world.questions.map((q) => (q.id === id ? read : q));
  delete activity.running;
  sendActivity();
  changed('overview', 'questions', 'receipts');
  return { question: read.id };
}

async function confirmTransaction(id: string, shown: string, asPrivate: boolean): Promise<void> {
  if (activity.running)
    throw new Refusal(409, 'busy', 'Es läuft schon etwas. Warte, bis es fertig ist.');
  const row = world.transactions.find(
    (t) => t.id === id && (asPrivate ? t.mayBePrivate : t.confirm),
  );
  if (!row) throw new Refusal(409, 'settled', 'Hier gibt es nichts mehr zu bestätigen.');
  if (row.match?.message !== shown)
    throw new Refusal(409, 'changed', 'Zu diesem Umsatz passt inzwischen etwas anderes.');
  activity.running = { job: 'answer', startedAt: new Date().toISOString(), stopping: false };
  await play(['browser', `Bucht ${row.name}`, 'umsatz']);
  row.state = 'assigned';
  delete row.confirm;
  delete row.mayBePrivate;
  delete row.missing;
  note(row.name, 'privat', 'user');
  delete activity.running;
  activity.browserOpen = false;
  sendActivity();
  changed('overview', 'transactions', 'log');
}

/** Der Nutzer meldet sich im Lexware-Fenster an. Danach fragt der Belegritter nach seinem Ja zu den Bedingungen. */
async function playSignIn(): Promise<void> {
  await sleep(PACE * 3);
  if (setup.waiting)
    setup = {
      state: 'missing',
      waiting: 'agree',
      terms: {
        text: 'Hiermit stimme ich den Nutzungsbedingungen zur Verwendung von API-Schlüsseln zu.',
        url: 'https://agb.lexware.de/lexware-office/public-api-lizenz--und-nutzungsbedingungen',
      },
    };
}

async function playCreate(): Promise<void> {
  await sleep(PACE * 3);
  if (setup.waiting) setup = { state: 'ready' };
}

async function remind(id: string): Promise<void> {
  const row = world.reports.invoices.find((i) => i.id === id && i.reminder === 'possible');
  if (!row) throw new Refusal(409, 'settled', 'Zu dieser Rechnung lege ich keine Erinnerung an.');
  await sleep(PACE * 2);
  row.reminder = 'done';
  note(row.customer, 'Zahlungserinnerung als Entwurf', 'user');
  changed('reports', 'log');
}

/** Belege und Rechnungen aus den Beispielen. Die Rechnung RE-1007 aus dem Gespräch gibt es nur hier. */
function documentOf(id: string): DocumentView {
  const receipt = world.receipts.find((r) => r.id === id);
  if (receipt)
    return {
      id,
      title: receipt.supplier,
      type: 'Ausgabe',
      state: receipt.state === 'booked' ? 'offen' : 'noch nicht gebucht',
      ...(receipt.number && { number: receipt.number }),
      ...(receipt.date && { date: receipt.date }),
      grossCents: receipt.grossCents ?? 0,
      shares: receipt.shares,
      files: id === 'b1' ? 2 : 1,
    };
  if (id === 'r9')
    return {
      id,
      title: 'Feierabend Bau GmbH',
      type: 'Rechnung',
      state: 'Entwurf',
      date: '2026-03-02',
      grossCents: 45387,
      shares: [],
      files: 0,
      preview: {
        draft: id,
        kind: 'invoice',
        customer: 'Feierabend Bau GmbH',
        prices: 'net',
        date: '2026-03-02',
        items: [
          {
            name: 'Zählerschrank prüfen',
            description: 'Mit Protokoll für den Netzbetreiber',
            quantity: 4,
            unit: 'Stunde',
            unitCents: 8000,
            cents: 32000,
          },
          { name: 'Anfahrt', quantity: 1, unit: 'pauschal', unitCents: 6140, cents: 6140 },
        ],
        taxes: [{ percent: 19, cents: 7247 }],
        netCents: 38140,
        taxCents: 7247,
        grossCents: 45387,
      },
    };
  const invoice = world.reports.invoices.find((i) => i.id === id);
  if (!invoice && id !== 'r0')
    throw new Refusal(409, 'settled', 'Diesen Beleg finde ich nicht mehr.');
  return {
    id,
    title: invoice?.customer ?? 'Feierabend Bau GmbH',
    type: 'Rechnung',
    state: 'überfällig',
    number: invoice?.number ?? 'RE-1007',
    date: '2026-01-17',
    ...(invoice?.due && { due: invoice.due }),
    grossCents: invoice?.grossCents ?? 95200,
    openCents: invoice?.openCents ?? 95200,
    shares: [],
    files: 1,
  };
}

async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  let text = '';
  for await (const chunk of req) text += chunk;
  return text ? JSON.parse(text) : {};
}

async function api(req: IncomingMessage, res: ServerResponse, path: string): Promise<void> {
  const json = (value: unknown, status = 200) =>
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value));
  const empty = (status = 204) => res.writeHead(status).end();
  const id = Number(path.split('/')[3]);
  const wanted = /^\/api\/documents\/([^/]+)$/.exec(path)?.[1];
  if (req.method === 'GET' && wanted) {
    const view = documentOf(decodeURIComponent(wanted));
    if (!new URL(req.url ?? '/', 'http://localhost').searchParams.has('file'))
      return void json(view);
    const amount = `${(view.grossCents / 100).toFixed(2).replace('.', ',')} €`;
    const lines = [view.title, `${view.type} ${view.number ?? ''}`, '', `Gesamtbetrag ${amount}`];
    return void res.writeHead(200, { 'content-type': 'application/pdf' }).end(samplePdf(lines));
  }

  switch (`${req.method} ${path.replace(/\/[ur]?\d+$/, '/:id')}`) {
    case 'GET /api/setup':
      return void json(setup);
    case 'POST /api/setup': {
      const { key, practice, signIn, agree } = await body(req);
      if (agree !== undefined) {
        setup = { state: 'missing', waiting: 'create' };
        void playCreate();
        return void json(setup);
      }
      if (signIn !== undefined) {
        setup = { state: 'missing', ...(signIn && { waiting: 'signIn' as const }) };
        if (signIn) void playSignIn();
        return void json(setup);
      }
      await sleep(PACE);
      if (practice === false) {
        setup = { state: 'missing' };
        return void json(setup);
      }
      if (String(key).includes('falsch'))
        throw new Refusal(409, 'key', 'Lexware kennt diesen Schlüssel nicht.');
      setup = { state: 'ready' };
      return void json(setup);
    }
    case 'GET /api/overview':
      return void json(overviewOf(world));
    case 'POST /api/mode':
      world.stage = (await body(req))['mode'] === 'work' ? 'work' : 'read';
      changed('overview');
      return void empty();
    case 'GET /api/receipts':
      return void json(world.receipts);
    case 'GET /api/inbox':
      return void json(world.inbox);
    case 'POST /api/inbox/folder':
      world.inbox = { ...world.inbox, folder: '/Benutzer/elektro-markus/Belege', waiting: [] };
      changed('inbox');
      return void json(world.inbox);
    case 'GET /api/mail':
      return void json(world.mail);
    case 'POST /api/mail':
      for await (const chunk of req) void chunk;
      world.mail = { state: 'waiting', url: 'https://accounts.google.com/' };
      changed('mail');
      return void json(world.mail);
    case 'DELETE /api/mail':
      world.mail = { state: 'off' };
      changed('mail');
      return void json(world.mail);
    case 'GET /api/assistant':
      return void json(world.assistant);
    case 'GET /api/providers':
      return void json(choices);
    case 'POST /api/assistant': {
      const wish = await body(req);
      const before = world.assistant.state === 'on' ? world.assistant : undefined;
      const chosen = choices.cloud.find((c) => c.id === (wish.provider ?? before?.provider));
      if (wish.key !== undefined && !String(wish.key).startsWith('sk-'))
        throw new Refusal(409, 'aiKey', `${chosen?.name} kennt diesen Schlüssel nicht.`);
      world.assistant = {
        state: 'on',
        provider: chosen?.id ?? 'local',
        modelId: String(wish.model ?? before?.modelId),
        model:
          chosen?.models.find((m) => m.id === wish.model)?.name ??
          String(wish.model ?? before?.model),
        company: chosen?.name ?? 'diesem Rechner',
        spent: 134_000,
      };
      changed('assistant');
      return void json(world.assistant);
    }
    case 'DELETE /api/assistant':
      for await (const chunk of req) void chunk;
      world.assistant = { state: 'off' };
      changed('assistant');
      return void json(world.assistant);
    case 'GET /api/business':
      return void json({ ...business, choices: businessChoices });
    case 'POST /api/business':
      business = (await body(req)) as unknown as NewBusiness;
      return void json({ ...business, choices: businessChoices });
    case 'GET /api/prompt':
      return void json({ text: prompt, usual: usualPrompt });
    case 'POST /api/prompt':
      prompt = String((await body(req)).text) || usualPrompt;
      return void json({ text: prompt, usual: usualPrompt });
    case 'GET /api/requests':
      return void json(
        Array.from({ length: 24 }, (_, i) => ({
          id: 24 - i,
          at: new Date(Date.now() - i * 1_800_000).toISOString(),
          host: 'api.openai.com',
          model: 'gpt-6.2-sol',
          purpose: 'Gespräch',
          gist:
            i % 2 === 0 ? 'Lass uns die offenen Belege durchgehen' : 'Ergebnis von „rueckfragen“',
          ...(i === 3 ? {} : { cost: 4_000 + i * 900 }),
        })),
      );
    case 'GET /api/requests/:id':
      return void json({
        text: 'Du und der Belegritter: Lass uns die offenen Belege durchgehen\n\nAssistent: Benutzt „rueckfragen“: {}',
      });
    case 'POST /api/inbox': {
      for await (const chunk of req) void chunk;
      const name = new URL(req.url ?? '/', 'http://localhost').searchParams.get('name') ?? '';
      if (!/\.(pdf|jpe?g|png|xml)$/i.test(name))
        throw new Refusal(
          409,
          'file',
          `${name}: Lexware nimmt nur PDF, JPG, PNG und E-Rechnungen als XML an.`,
        );
      world.inbox.waiting = [...world.inbox.waiting, name];
      return void json(world.inbox, 201);
    }
    case 'GET /api/taxes':
      return void json(taxes);
    case 'POST /api/taxes/draft':
      req.resume();
      return void json({
        rates: ['2027-02-15', '2027-05-18', '2027-08-16'].map((day) => ({
          tax: 'trade',
          day,
          cents: 130_000,
        })),
        unsure: [{ tax: 'trade', day: '2027-11-15' }],
      });
    case 'POST /api/taxes': {
      const { year, rates, filer, notice = [] } = (await body(req)) as unknown as NewTaxes;
      taxes = {
        ...taxes,
        year,
        papers: [...taxes.papers, ...notice.map((tax) => ({ tax, year }))],
        rates: [
          ...taxes.rates.filter((r) => !r.day.startsWith(year)),
          ...rates.map((r) => ({ ...r, state: 'open' as const })),
        ],
        ...(filer ? { filer } : {}),
      };
      return void json(taxes);
    }
    case 'GET /api/reports':
      return void json(world.reports);
    case 'POST /api/reports': {
      const percent = (await body(req))['incomeTaxPercent'] as number | null;
      const month = world.reports.month;
      if (month) {
        delete month.incomeTaxPercent;
        delete month.reserveCents;
        if (percent !== null) {
          month.incomeTaxPercent = percent;
          month.reserveCents = month.vatCents + Math.round((month.profitCents * percent) / 100);
        }
      }
      changed('reports');
      return void empty();
    }
    case 'GET /api/questions':
      return void json(world.questions);
    case 'GET /api/transactions':
      return void json(world.transactions);
    case 'POST /api/transactions/:id':
      {
        const { shown, asPrivate } = await body(req);
        await confirmTransaction(path.split('/')[3] ?? '', String(shown ?? ''), asPrivate === true);
      }
      return void empty();
    case 'POST /api/reminders/:id':
      await remind(path.split('/')[3] ?? '');
      return void empty();
    case 'POST /api/paypal/draft':
      for await (const chunk of req) void chunk;
      return void json({
        draft: 'paypal-1',
        from: '2026-02-01',
        to: '2026-02-28',
        count: 14,
        inCents: 84250,
        outCents: 82315,
        feeCents: 1935,
        otherCurrency: 1,
        accounts: ['Rücklagen', 'PayPal'],
      } satisfies PaypalPreview);
    case 'POST /api/paypal':
      changed('transactions');
      return void json({ imported: 12, known: 2 } satisfies PaypalResult);
    case 'GET /api/rules':
      return void json(world.rules);
    case 'GET /api/log':
      return void json(world.log);
    case 'POST /api/log/:id': {
      const row = world.log.find((e) => e.id === id && e.outcome === 'unclear');
      if (!row) throw new Refusal(409, 'settled', 'Zu diesem Eintrag ist nichts mehr zu klären.');
      row.outcome = (await body(req))['happened'] ? 'done' : 'failed';
      row.detail = 'Du hast in Lexware nachgesehen.';
      changed('overview', 'log');
      return void empty();
    }
    case 'POST /api/questions/:id':
      await answer(id, (await body(req))['answer']);
      return void empty();
    case 'POST /api/reading/:id':
      return void json(await readAgain(id));
    case 'POST /api/rules/:id': {
      const rule = world.rules.find((r) => r.id === id);
      if (!rule) throw new Refusal(409, 'unknownRule', 'Diese Regel gibt es nicht mehr.');
      rule.autonomous = (await body(req))['autonomous'] === true;
      changed('rules');
      return void json(rule);
    }
    case 'GET /api/suggestions':
      return void json(world.suggestions);
    case 'POST /api/suggestions/:id': {
      const found = world.suggestions.find((s) => s.id === id);
      if (!found) throw new Refusal(409, 'settled', 'Dieser Vorschlag ist schon erledigt.');
      if ((await body(req))['accept'] === true)
        world.rules.push({
          id: nextRule++,
          text: found.text,
          meaning: found.meaning,
          autonomous: false,
        });
      world.suggestions = world.suggestions.filter((s) => s !== found);
      changed('rules', 'suggestions');
      return void empty();
    }
    case 'DELETE /api/rules/:id':
      world.rules = world.rules.filter((r) => r.id !== id);
      changed('rules');
      return void empty();
    case 'POST /api/jobs': {
      const order = await body(req);
      const job = order['job'] as Job;
      if (activity.running)
        throw new Refusal(409, 'busy', 'Es läuft schon etwas. Warte, bis es fertig ist.');
      void run(job, order['receipt'] as string | undefined);
      return void empty(202);
    }
    case 'GET /api/followUps':
      return void json(followUps);
    case 'DELETE /api/followUps/:id':
      followUps = followUps.filter((f) => f.id !== id);
      changed('followUps');
      return void empty();
    case 'GET /api/notes':
      return void json(notes);
    case 'DELETE /api/notes/:id':
      notes = notes.filter((n) => n.id !== id);
      changed('notes');
      return void empty();
    case 'GET /api/chat': {
      const search = new URL(req.url ?? '/', 'http://localhost').searchParams.get('search') ?? '';
      const messages = chat.filter((m) => m.text.toLowerCase().includes(search.toLowerCase()));
      return void json({
        waiting: chat.filter((m) => m.state === 'waiting'),
        messages,
        more: false,
        thinking,
        ideas: IDEAS,
      });
    }
    case 'POST /api/chat': {
      const { text: written, press } = await body(req);
      const text = String(written ?? IDEAS.find((i) => i.press === press)?.text ?? press);
      tell({ by: 'user', text });
      void reply(text);
      return void empty(201);
    }
    case 'POST /api/chat/:id': {
      const found = chat.find((m) => m.id === id && m.state === 'waiting');
      if (!found) throw new Refusal(409, 'settled', 'Das ist schon erledigt.');
      const yes = (await body(req))['yes'] === true;
      found.state = yes ? 'accepted' : 'declined';
      changed('chat');
      if (!yes) return void empty();
      if (found.sales) tell({ by: 'ritter', text: 'Die Rechnung liegt als Entwurf in Lexware.' });
      else {
        tell({ by: 'ritter', text: 'Ich buche die Belege.', state: 'running' });
        const message = chat.at(-1);
        void run('bookReceipts').then(() => {
          if (!message) return;
          delete message.state;
          message.text = 'Fertig. 4 Belege angesehen.';
          message.page = 'receipts';
          changed('chat');
        });
      }
      return void empty();
    }
    case 'POST /api/pause':
      activity.paused = true;
      tell({
        by: 'ritter',
        text: 'Angehalten. Ich habe mittendrin abgebrochen. Bevor ich weitermache, sehe ich nach, was davon in Lexware noch angekommen ist. Warum hast du angehalten? Soll ich weitermachen, etwas anders machen oder es lassen?',
      });
      sendActivity();
      return void empty();
    case 'POST /api/resume':
      delete activity.paused;
      resumed();
      sendActivity();
      return void empty();
    case 'POST /api/stop':
      delete activity.paused;
      if (activity.running) activity.running.stopping = true;
      resumed();
      sendActivity();
      return void empty();
    case 'GET /api/events':
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
      clients.add(res);
      req.on('close', () => clients.delete(res));
      write(res, { type: 'activity', activity });
      if (lastFrame && activity.browserOpen) write(res, lastFrame);
      return;
    default:
      throw new Refusal(404, 'unknown', 'Das gibt es hier nicht.');
  }
}

async function file(res: ServerResponse, path: string): Promise<void> {
  const name = extname(path) ? normalize(path) : '/index.html';
  const content = await readFile(join(DIST, name)).catch(() => null);
  res.setHeader('content-security-policy', CSP);
  if (!content) return void res.writeHead(404).end();
  res
    .writeHead(200, { 'content-type': TYPES[extname(name)] ?? 'application/octet-stream' })
    .end(content);
}

createServer((req, res) => {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname;
  const work = path.startsWith('/api/') ? api(req, res, path) : file(res, path);
  work.catch((error: unknown) => {
    const refusal =
      error instanceof Refusal ? error : new Refusal(500, 'internal', 'Das hat nicht geklappt.');
    const answer: ApiError = { code: refusal.code, message: refusal.message };
    res
      .writeHead(refusal.status, { 'content-type': 'application/json' })
      .end(JSON.stringify(answer));
  });
}).listen(PORT, '127.0.0.1', () => console.log(`Gespielter Server: http://localhost:${PORT}`));
