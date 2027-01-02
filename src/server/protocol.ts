/**
 * Was Oberfläche und Server austauschen. Nur Typen, damit beide Seiten dieselbe Datei benutzen.
 *
 * GET  /api/setup                    → Setup. Wartet, bis ein laufender Versuch zu Ende ist.
 * POST /api/setup           { key? } → Setup. Prüft den Schlüssel bei Lexware und merkt ihn sich. Ohne `key` ein neuer Versuch mit dem gespeicherten.
 * POST /api/setup   { signIn }       → Setup. Öffnet Lexware zum Anmelden und holt dort einen neuen Schlüssel, oder bricht das ab. Der Stand kommt mit `GET /api/setup`.
 * POST /api/setup   { practice }     → Setup. Öffnet den Übungsbetrieb oder verlässt ihn. Was darin geschah, ist danach weg.
 * GET  /api/overview                 → Overview
 * POST /api/mode            Mode     → 204. Gilt für diesen Betrieb und bleibt gemerkt. 409, solange etwas läuft.
 * GET  /api/receipts                 → ReceiptRow[]
 * GET  /api/documents/:id            → DocumentView. Ein Beleg, eine Rechnung oder ein Angebot zum Ansehen. Mit `?file=0` kommt statt der Angaben die erste Datei dazu, immer als PDF, JPEG oder PNG.
 * GET  /api/inbox                    → Inbox
 * GET  /api/mail                     → MailSetup
 * POST /api/mail                     → MailSetup. Mit `url` geht es weiter, sobald der Nutzer sich dort angemeldet hat.
 * DELETE /api/mail                   → MailSetup. Vergisst das Postfach auf diesem Rechner.
 * GET  /api/phones                   → PhoneSetup
 * POST /api/phones                   → PhoneSetup mit neuem QR-Code. Der vorige gilt dann nicht mehr.
 * POST /api/phones/confirm { number } → PhoneSetup. Der Nutzer hat die Zahlen auf beiden Geräten verglichen.
 * DELETE /api/phones                 → PhoneSetup. Verwirft den QR-Code und ein Handy, das noch wartet.
 * DELETE /api/phones/:id             → PhoneSetup. Entfernt dieses Handy.
 * GET  /api/assistant                → AssistantSetup
 * GET  /api/providers                → AiChoices
 * POST /api/assistant     NewMind → AssistantSetup. Schlüssel und Modell werden beim Anbieter geprüft, bevor sie gelten.
 * DELETE /api/assistant              → AssistantSetup. Vergisst den Schlüssel auf diesem Rechner.
 * GET  /api/prompt                   → Prompt
 * POST /api/prompt        { text }   → Prompt. Gilt ab der nächsten Nachricht. Leer oder gleich dem mitgelieferten heißt: zurück zum Standard.
 * GET  /api/requests?before=         → SentRow[], die neueste zuerst. Leer, wenn vor dieser Nummer nichts mehr liegt.
 * GET  /api/requests/:id             → SentText. Was genau an den KI-Anbieter ging.
 * POST /api/inbox?name=…    Datei    → Inbox. Der Inhalt der Datei steht unverändert im Rumpf. Hochgeladen wird erst mit dem Auftrag `uploadReceipts`.
 * POST /api/inbox/folder             → Inbox. Der Nutzer sucht im Fenster seines Betriebssystems einen Ordner aus.
 * GET  /api/taxes                    → TaxInfo
 * POST /api/taxes          NewTaxes → TaxInfo
 * POST /api/taxes/draft    Datei    → TaxNoticeInfo. Sucht in einem Bescheid die Vorauszahlungen. Der Text bleibt auf dem Rechner, gemerkt wird nichts.
 * GET  /api/reports                  → Reports
 * POST /api/reports        TaxShare → Merkt sich den Einkommensteuersatz für die Rücklage, bis Belegritter schließt.
 * POST /api/reminders/:id            → Legt zu dieser Rechnung eine Zahlungserinnerung als Entwurf an. Kommt zurück, wenn sie in Lexware steht. Verschickt wird nichts.
 * GET  /api/questions                → QuestionRow[]
 * POST /api/questions/:id   Answer   → 204, sobald gebucht und nachgesehen ist. 409, wenn gerade etwas läuft oder die Frage erledigt ist.
 * GET  /api/transactions             → TransactionRow[]
 * POST /api/paypal/draft    Datei    → PaypalPreview. Liest den Bericht und sucht in Lexware die Konten, in die er passt. Ändert nichts.
 * POST /api/paypal          PaypalImport → PaypalResult. Liest die gezeigten Umsätze in Lexware ein, ohne die, die dort schon stehen.
 * GET  /api/rules                    → RuleRow[]
 * POST /api/rules/:id       RuleTrust → RuleRow
 * GET  /api/suggestions              → SuggestionRow[]
 * POST /api/suggestions/:id SuggestionAnswer → 204. Abgelehntes kommt nicht wieder.
 * DELETE /api/rules/:id              → 204
 * GET  /api/log                      → LogRow[]
 * POST /api/log/:id         Settled  → 204. Der Nutzer hat in Lexware nachgesehen, wie eine unklare Änderung ausging.
 * POST /api/jobs            NewJob   → 202, 409 wenn schon etwas läuft
 * POST /api/transactions/:id Confirmation → Bestätigt, was Belegritter zu diesem Umsatz meint. 409, wenn er inzwischen etwas anderes meint. Kommt zurück, wenn es in Lexware steht und nachgesehen ist.
 * POST /api/pause                    → 204. Beendet den laufenden Schritt noch und hält dann alles an, auch was ansteht.
 * POST /api/resume                   → 204. Der unterbrochene Auftrag beginnt von vorn, danach geht es mit dem Rest weiter. Fertiges bleibt fertig.
 * POST /api/stop?work=…              → 204. Beendet den laufenden Schritt noch, fängt aber keinen neuen an. Ohne `work` gilt es für alles, auch für das, was ansteht.
 * GET  /api/chat?before=…&search=… → ChatPage. Die letzten Nachrichten, mit `before` die vor dieser Nummer, mit `search` nur Treffer.
 * POST /api/chat    Sentence | Press | PressRelease | PressReopen | PressDeposit | PressCash → 201. Einen Satz versteht der Assistent, ein Knopf nennt das Kommando selbst. Die Antwort steht danach im Gespräch.
 * POST /api/chat/:id        ChatAnswer → 204. Ja oder Nein zu etwas, das auf den Nutzer wartet. Jede Nachricht nimmt nur eine Antwort an.
 * GET  /api/notes                    → NoteRow[]. Der Merkzettel, der neueste Eintrag zuerst. Neues kommt nur über das Gespräch darauf.
 * DELETE /api/notes/:id              → 204
 * GET  /api/followUps                → FollowUpRow[]. Worauf der Belegritter an einem Tag von selbst zurückkommt, das Nächste zuerst.
 * DELETE /api/followUps/:id          → 204
 * POST /api/seen            UiSeen   → 201. Was die Oberfläche zeigt und was darin geschieht, für den Mitschnitt. Nur bei der Entwicklung.
 * POST /api/remarks         Remark   → 201. Schreibt eine Anmerkung in den Mitschnitt. Den gibt es nur bei der Entwicklung.
 * GET  /api/events                   → Server-Sent Events, je Nachricht ein LiveEvent als JSON. Zu Beginn kommt immer ein `activity`.
 *
 * Solange `Setup.state` nicht `ready` ist, gibt es außerdem nur den Assistenten und seine Anbieter. Alles andere antwortet mit 409 und dem Code `setup`.
 * Fehler kommen immer als ApiError. Die Anmeldung steckt in einem Cookie, das der Server beim Öffnen setzt.
 * Beträge sind ganze Cent, Ausgaben negativ. Tage sind `JJJJ-MM-TT`, Zeitpunkte ISO 8601.
 */
export interface ApiError { code: string; /** Ein Satz für den Nutzer, der sagt, was zu tun ist. */ message: string }

/** Übungsbetrieb, *Nur ansehen* und *Arbeiten*. */
export type Stage = 'practice' | 'read' | 'work';
export interface Mode { mode: 'read' | 'work' }

/** Die Verbindung zu Lexware. `missing`: Es braucht einen Schlüssel. `failed`: Ein neuer Versuch genügt. `message` ist ein Satz für den Nutzer, auch bei `ready`. */
export interface Setup { state: 'missing' | 'failed' | 'ready'; message?: string; /** `signIn`: Der Nutzer meldet sich im Lexware-Fenster an. `agree`: Er entscheidet über `terms`. `create`: Der Schlüssel entsteht. */ waiting?: 'signIn' | 'agree' | 'create'; /** Wozu Lexware seine Zustimmung verlangt, in dessen Worten und mit dessen Link. */ terms?: { text: string; url: string }; /** Statt mit Lexware mit dem Übungsbetrieb verbunden. */ practice?: true }
export type NewKey = { key?: string } | { practice: boolean } | { signIn: boolean } | /** Ja zu den Bedingungen unter dieser Adresse. */ { agree: string };

export interface Overview {
  stage: Stage;
  companyName: string;
  /** Ob das Lexware-Fenster angemeldet ist. `unknown`, solange es noch nicht offen war. */
  signedIn: boolean | 'unknown';
  /** Ob die Texterkennung auf diesem Rechner liegt. Ohne sie kann Belegritter keine Belege lesen. */
  canRead: boolean;
  /** Ein Satz, solange die gebuchte Version von Lexware Office nicht reicht. */
  tariff?: string;
  /** Kurz vor dem Ende der Testzeit und danach. `month` und `year` sind die Bezahlseiten, `ordered` heißt: Der Nutzer hat eine davon schon geöffnet. */
  subscription?: { text: string; over: boolean; month: string; year: string; ordered: boolean };
  /** Es gibt eine neuere Version des Belegritters. `urgent`: Darunter ist ein Sicherheitsupdate. */
  newVersion?: { version: string; urgent: boolean };
  /** Alles, was noch auf Erledigung wartet. Ein Beleg mit offener Rückfrage zählt nur bei den Rückfragen. Danach richtet sich die Größe des Bürokratiemonsters. */
  open: { receipts: number; questions: number; /** So viele davon nennen eine fremde Bankverbindung. */ fraud?: number; transactions: number; /** Ungebuchte Belege, um die sich der Nutzer selbst kümmert. Sie zählen beim Monster nicht mit. */ left: number };
  /** Ob er die Umsätze seit dem Start schon gelesen hat. Vorher sagt eine 0 nichts. */
  transactionsRead: boolean;
  done: { receipts: number; transactions: number };
  /** Gebuchte Rechnungen von Lieferanten, die noch zu bezahlen sind, mit je einer Zeile in `names`. In `rests` steht, was nach einer Teilzahlung übrig ist: Oft ist das Skonto oder ein Guthaben, deshalb zählt es nicht mit. In `untraced` steht je Lieferant, was laut Beleg bezahlt ist, ohne dass eine Zahlung dazu bekannt ist. */
  toPay: { count: number; cents: number; names: string[]; rests: string[]; untraced: string[] };
  /** Was laut Lexware schon bezahlt sein müsste: jede Steuer und die ältesten Rechnungen. `more` fasst die übrigen zusammen. */
  late: { rows: LateRow[]; more?: { count: number; cents: number } };
  /** Zahlungen, die nach einer Regel des Nutzers fällig sind und fehlen. */
  missing: MissingRow[];
  /** Abbuchungen, von denen eine zu viel sein könnte, je ein Satz. */
  paidTwice: string[];
}
/** `id` ist die Kennung des Belegs in Lexware, `text` nennt Empfänger, Betrag und Tag. `what` steht vorn: bei Steuern die Steuerart, sonst der Empfänger. */
export interface LateRow { id: string; what: string; text: string; tax: boolean }
/** `id` ist die Nummer der Regel. */
export interface MissingRow { id: number; overdue: boolean; /** Steht schon unter `late`. */ late?: true; message: string }

export interface Share { category: string; grossCents: number; taxPercent: number; /** Der Betrieb schuldet diese Steuer selbst, sie steckt nicht im Betrag (§ 13b). */ owed?: true; /** Der Betrieb bekommt sie nicht zurück, weil er Kleinunternehmer ist oder steuerfrei arbeitet. Der volle Betrag ist die Ausgabe. */ lost?: true }

/** `doubtful`: angesehen, aber nicht gebucht. Eine Rückfrage gibt es dazu nicht, die entsteht erst beim Buchen. */
export interface ReceiptRow {
  id: string; supplier: string; number?: string; date?: string; grossCents?: number; /** Der Betrag als Text, solange kein Eurobetrag feststeht, etwa „45,00 USD“, oder nur die Zahl, solange der Beleg ungelesen ist. */ foreign?: string;
  state: 'waiting' | 'question' | 'doubtful' | 'clear' | 'booked' | 'left';
  /** Nur bei `left`: Hier ist nichts mehr zu tun, etwa bei einem doppelten Beleg. */ finished?: true;
  shares: Share[];
  /** Die Regeln oder der Grund, in ganzen Sätzen. */
  reason: string;
}

/** Etwas, das sich im Großen ansehen lässt. `id` gehört bei `document` zu GET /api/documents/:id, bei `transaction` zu einem TransactionRow. */
export interface Viewable { kind: 'document' | 'transaction'; id: string; label: string }
/** `files` zählt die Dateien. `why` sagt, warum es keine gibt. */
export interface DocumentView { id: string; title: string; type: string; state: string; number?: string; date?: string; due?: string; grossCents: number; /** Wie bei `ReceiptRow`. */ foreign?: string; openCents?: number; shares: Share[]; files: number; why?: string; /** Nur bei einem Entwurf, denn ein fertiges Blatt gibt es davon noch nicht. */ preview?: SalesPreview }

/** Der Ordner auf diesem Rechner, aus dem Belege zu Lexware kommen, und was dort noch wartet. */
export interface Inbox { folder: string; waiting: string[]; /** Ob der Nutzer einen anderen Ordner aussuchen kann. Das geht nur in der Desktop-Anwendung. */ movable?: true }
/** Das Postfach, in dem Belegritter nach fehlenden Belegen sucht. `unavailable`: Diese Fassung kann sich bei Google nicht ausweisen. `waiting`: Der Nutzer muss sich noch unter `url` anmelden. `message` ist ein Satz für den Nutzer. */
export interface MailSetup { state: 'unavailable' | 'off' | 'waiting' | 'on'; url?: string; message?: string }
/** Der Zugang vom Handy. `unavailable`: Diese Fassung hat keinen Vermittler. `online`: Der Rechner ist mit ihm verbunden. `code` kommt nur direkt nach dem Koppeln-Wunsch und gilt fünf Minuten; `rows` sind die Zeilen des QR-Codes, `1` ist dunkel. */
export type PhoneSetup = { state: 'unavailable' } | { state: 'off' | 'on'; online: boolean; phones: PhoneRow[]; code?: { url: string; rows: string[] }; /** Dieses Handy wartet darauf, dass der Nutzer es bestätigt. Es zeigt dieselbe Zahl. */ asking?: { name: string; number: string } };
export interface PhoneRow { id: string; name: string; since: string; connected: boolean }
/** Womit der Assistent denkt. `spent` sind die Kosten von heute in millionstel Dollar. `fixed`: Der Schlüssel kommt aus der Umgebung und lässt sich hier nicht ändern. */
export type AssistantSetup = { message?: string; /** Hier meldet sich der Nutzer gerade beim Anbieter an. Wie es ausgeht, sagt `GET signin`. */ waiting?: string; /** Eine Empfehlung zur gewählten KI, wenn sie nicht zu besonders heiklen Daten passt. */ advice?: string } & ({ state: 'off' } | { state: 'on'; provider: AiProvider; modelId: string; model: string; /** Bei wem, etwa „OpenAI“. */ company: string; /** Wie bei `AiCompany`. */ contract?: string; /** Auf diesem Rechner: Nichts geht hinaus, und es kostet nichts. */ local?: true; /** Es läuft über ein Abo des Nutzers. Wie viel davon verbraucht ist, zeigt diese Seite. */ usage?: string; spent: number; fixed?: true });
export type AiProvider = 'openai' | 'chatgpt' | 'anthropic' | 'google' | 'mistral' | 'hetzner' | 'stackit' | 'scaleway' | 'openrouter' | 'local';
export interface AiModel { id: string; name: string; /** Wie bei `AiCompany`, wenn es bei diesem Modell anders ist. */ data?: string }
/** `place` steht im Satz hinter dem Namen, etwa „in den USA“. Das erste Modell ist vorausgewählt. */
export interface AiCompany { id: Exclude<AiProvider, 'local'>; name: string; /** Was dort mit dem Gespräch geschieht, dazu unser Tipp. */ data: string; /** Statt eines Schlüssels genügt die Anmeldung im Browser. */ signIn?: true; /** Ein paar Wörter unter dem Namen, etwa „mit deinem Abo“. */ note?: string; place: string; country: 'de' | 'fr' | 'us'; /** Die Seite mit dem Vertrag zur Auftragsverarbeitung. */ contract: string; /** Der Weg zum Schlüssel, je Seite ein Schritt. */ way: { page: string; url: string; text: string }[]; models: AiModel[] }
/** Was der Nutzer wählen kann. `local` sind die Modelle, die schon auf diesem Rechner liegen. */
export interface AiChoices { cloud: AiCompany[]; local: AiModel[]; /** Eine Empfehlung, wenn der Betrieb mit besonders heiklen Daten arbeitet. */ advice?: string }
/** `agreed` heißt, der Nutzer hat gelesen, wohin das Gespräch geht, und zugestimmt. `key` fehlt beim Modell auf diesem Rechner und wenn der Anbieter gleich bleibt oder sich der Nutzer dort anmeldet. */
export interface NewMind { provider: AiProvider; model: string; key?: string | undefined; agreed: true }
/** Der Startprompt des Assistenten. `usual` ist der mitgelieferte. */
export interface Prompt { text: string; usual: string }
/** Was der Nutzer über seinen Betrieb sagt. */
export interface NewBusiness { trades: string[]; text: string }
/** Eine Vorauszahlung laut Bescheid. `income`: Einkommensteuer samt Soli und Kirchensteuer, bei einer GmbH Körperschaftsteuer. `trade`: Gewerbesteuer. `paid` hat der Nutzer selbst gesagt. */
export interface TaxRate { tax: 'income' | 'trade'; /** JJJJ-MM-TT */ day: string; cents: number; paid?: true | undefined }
/** Wer die Umsatzsteuer-Voranmeldung abgibt: die Steuerkanzlei, der Nutzer in Lexware oder der Nutzer bei ELSTER. `none`: Das Finanzamt hat den Betrieb davon befreit. */
export type VatFiler = 'advisor' | 'lexware' | 'elster' | 'none';
/** Ersetzt die Raten dieses Jahres. */
export interface NewTaxes { year: string; rates: TaxRate[]; filer?: VatFiler | undefined; /** Bis zu diesem Tag im Monat will die Kanzlei die Daten des Vormonats. */ handoverDay?: number | undefined; /** Zu diesen Steuern gehört der eben abgelesene Bescheid. Er bleibt auf dem Rechner, bis er an einen Beleg kommt. */ notice?: TaxRate['tax'][] | undefined }
/** Was in einem Bescheid steht. `unsure` sind Termine, zu denen kein Betrag sicher zu erkennen war. */
export interface TaxNoticeInfo { rates: TaxRate[]; unsure: { tax: TaxRate['tax']; day: string }[] }
/** `days` sind die üblichen Termine der wählbaren Jahre. `unknown`: Der Tag ist vorbei, aber so neue Umsätze kennt der Belegritter noch nicht. */
export interface TaxInfo { year: string; days: Record<string, { income: string[]; trade: string[] }>; rates: (TaxRate & { state: 'paid' | 'late' | 'unknown' | 'open' })[]; /** Diese Bescheide liegen auf dem Rechner. */ papers: { tax: TaxRate['tax']; year: string }[]; filer?: VatFiler; handoverDay?: number; /** Was die Umsätze und Exporte nahelegen. */ guess?: VatFiler; company: boolean; /** Freie Berufe zahlen keine Gewerbesteuer. */ trade: boolean; /** Ob der Betrieb Umsatzsteuer ausweist. */ vat: boolean }
export interface BusinessInfo extends NewBusiness { choices: { id: string; name: string }[] }
/** Eine Anfrage an den KI-Anbieter. `cost` in millionstel Dollar, fehlt ohne Antwort. */
export interface SentRow { id: number; at: string; host: string; model: string; purpose: string; cost?: number; /** Worum es ging, in einer Zeile. */ gist: string }
export interface SentText { text: string }

export interface QuestionRow {
  id: number; /** Der Beleg dazu. */ receipt: string; askedAt: string; supplier: string; number?: string; date?: string; grossCents?: number; /** Wie bei `ReceiptRow`. */ foreign?: string; /** Die Abbuchung, die dazu passt und noch keinem Beleg zugeordnet ist. */ debit?: { date: string; cents: number };
  /** Was daran zweifelhaft ist, je Zweifel ein Satz. */
  doubts: string[];
  /** Die Posten des Belegs in seiner Reihenfolge, nur wenn es mehrere sind. */
  positions?: { text: string; grossCents: number; taxPercent: number }[];
  /** Was der Beleg zu Steuer und Zahlung sagt, je Zeile ein Eintrag. */
  remarks?: string[];
  /** Von diesem Lieferanten gibt es noch zu wenige Rechnungen, um den Betrag zu vergleichen. */
  few?: true;
  /** Fehlt, wenn es nichts vorzuschlagen gibt. Dann bleibt nur „leave“. */
  proposal?: Share[];
  /** Vor dem Buchen braucht er Anlass und Teilnehmer eines Geschäftsessens. */
  needsMeal?: true;
  /** Belegritter konnte den Beleg nicht sicher lesen. */
  poor?: true;
  /** Er darf fragen, ob der KI-Anbieter ihn abliest. */
  maySend?: true;
  /** Es fehlt nur noch das Ja des Nutzers: Die Kategorie sagt seine Regel oder jede frühere Buchung dieses Absenders. */
  asUsual?: true;
  /** Eine fremde Bankverbindung: Vor dem Buchen soll der Nutzer nachfragen. */
  fraud?: true;
  /** Diesen Beleg gibt es offenbar schon. Dann liegt „Nicht buchen“ näher. */
  twin?: true;
}
/** Das Ja des Nutzers, genau diesen einen Beleg an den KI-Anbieter zu schicken. */
export interface SendReceipt { agreed: true }
/** Die Rückfrage mit dem, was dabei herauskam. Fehlt, wenn der Beleg inzwischen erledigt ist. */
export interface ReadAgain { question?: number }
/** `finished` nur zusammen mit `leave`: Der Beleg ist erledigt und wird nicht gebucht. */
export interface Answer { answer: 'book' | 'leave'; finished?: true | undefined; meal?: Meal | undefined }
/** `occasion` hat höchstens 80 Zeichen, `guests` höchstens 150. */
export interface Meal { occasion: string; guests: string }

export interface TransactionRow {
  id: string; account: string; date: string; name: string; purpose: string; cents: number;
  state: 'open' | 'suggested' | 'partial' | 'assigned';
  /** Nur bei `partial`: Dieser Rest ist noch offen. */
  openCents?: number;
  /** Was Belegritter dazu meint. `sure` heißt, er würde es selbst verknüpfen. */
  match?: { sure: boolean; message: string; /** Die Belege, um die es geht. */ show?: Viewable[] };
  /** Geld ging ab, und in Lexware liegt kein Beleg dazu. */
  missing?: true;
  /** Nur bei `missing`: was die Suche im Postfach ergab. */
  mail?: string;
  /** Was ein Ja des Nutzers bewirkt. Fehlt, wenn es nichts zu bestätigen gibt. */
  confirm?: 'link' | 'partial' | 'discount' | 'dunning' | 'private' | 'transit';
  /** Eine Abbuchung, zu der nichts passt. Der Nutzer darf sie von sich aus für privat erklären. */
  mayBePrivate?: true;
  /** Selbst eingezahltes Bargeld, noch nicht zugeordnet. Es kam vermutlich aus der Kasse. */
  fromCash?: true;
  /** Was der Nutzer dazu gesagt hat. */
  remark?: string;
  /** Jemand anders hat sie gebucht, etwa die Kanzlei. Sie zählt nicht mehr als offen. */
  settled?: true;
}

/** `shown` ist `match.message`, wie der Nutzer sie gelesen hat. */
export interface Confirmation { shown: string; /** Der Nutzer erklärt die Zahlung von sich aus für privat. */ asPrivate?: true | undefined }

/** `meaning` sagt in festen Worten, wie Belegritter den Satz des Nutzers verstanden hat. */
export interface RuleRow { id: number; text: string; meaning: string; /** Ob Belegritter danach ohne Rückfrage bucht. Fehlt bei Regeln, die nichts buchen. */ autonomous?: boolean }
export interface SaveRule { draft: string; replaces?: number | undefined }
export interface RuleTrust { autonomous: boolean }
export interface Sentence { text: string }
/** Was ohne weitere Angaben geht, dieselbe Liste wie `pressable` im Kern. */
export type PressName = 'openQuestions' | 'uploadReceipts' | 'bookReceipts' | 'previewReceipts' | 'readTransactions' | 'linkTransactions' | 'searchMail' | 'searchAmazon' | 'openInvoices' | 'unpaidBills' | 'readMonth' | 'fetchBwa' | 'prepareVat' | 'exportMonth' | 'suggestRules' | 'checkBooks' | 'reviewBookings';
/** Ein Knopf. `month` gehört zu `exportMonth`. */
export interface Press { press: PressName; month?: string }
/** Der Knopf an einer Zahlung, die falsch zugeordnet ist. Was daran hängt, zeigt das Gespräch, gelöst wird erst mit dem Ja. */
export interface PressRelease { press: 'release'; transaction: string }
/** Der Knopf an einer abgehakten Zahlung, die doch noch offen ist. */
export interface PressReopen { press: 'reopen'; transaction: string }
/** Der Knopf an einer Bareinzahlung, die aus der Kasse kam. Umgebucht wird erst mit dem Ja. */
export interface PressDeposit { press: 'fromCash'; transaction: string }
/** Der Knopf an einem Eintrag im Kassenbuch, der nicht stimmt. `entry` ist die Zeile im Logbuch. Storniert wird erst mit dem Ja. */
export interface PressCash { press: 'cancelCash'; entry: number }
/** Ein Vorschlag zum Antippen, passend zu dem, was gerade ansteht. */
export interface Idea { press: PressName; text: string }
export interface RuleDraft { draft: string; meaning: string; /** Eine vorhandene Regel, die schon dasselbe sagt. Dann gibt es nichts zu speichern. */ sameAs?: number; /** Eine vorhandene Regel, die dasselbe sagt, aber noch vor jeder Buchung fragt. Der Entwurf tritt an ihre Stelle. */ trusts?: number; /** Was dem Nutzer vor dem Speichern auffallen soll. */ notes: string[] }

/** Eine Regel, die Belegritter vorschlägt: gelernt aus gebuchten Belegen oder mitgeliefert. `why` begründet sie in ganzen Sätzen. */
export interface SuggestionRow { id: number; source: 'books' | 'catalog'; text: string; meaning: string; why: string; /** Belege desselben Lieferanten, die anders gebucht sind. */ deviating: string[] }
export interface SuggestionAnswer { accept: boolean }

/** Ob eine unklare Änderung in Lexware angekommen ist. */
export interface Settled { happened: boolean }
export interface LogRow { id: number; at: string; subject: string; change: string; /** Dasselbe ohne Anlass und Gäste, Verwendungszweck und Mailadresse. Nur das erfährt der Assistent. */ told?: string; reason: string; outcome: 'done' | 'failed' | 'unclear'; /** Eine Änderung an einem Beleg. */ receipt?: true; /** Diese Buchung gilt noch. Der Beleg lässt sich auf Zuruf umbuchen. */ current?: true; /** Ein Eintrag im Kassenbuch, der noch gilt. Er lässt sich stornieren. */ cash?: true; /** Die Zahlung, deren Zuordnung noch gilt. Sie lässt sich lösen. */ payment?: string; /** Eine Datei, die nach Lexware ging. */ uploaded?: true; /** Nur der Nutzer kann sagen, wie es ausging. Den Rest klärt Belegritter beim nächsten Nachsehen selbst. */ ask?: true; /** `match`: Belegritter allein, weil alles eindeutig passte. */ by: 'rule' | 'match' | 'user'; /** Die Regeln dahinter im Wortlaut von damals. */ rules?: string[]; detail?: string }

/** Auskünfte, die nur lesen. `month` und `findings` fehlen, bis der passende Auftrag gelaufen ist. */
export interface Reports { invoices: InvoiceRow[]; /** Monate mit Belegen, der neueste zuerst. */ months: string[]; month?: MonthRow; findings?: FindingRow[]; binder?: BinderRow; export?: ExportRow; outlook: OutlookRow }
/** Eine Abbuchung, die immer wiederkommt. `every` ist der Abstand in Monaten. */
export interface CostRow { name: string; cents: number; /** Der Betrag schwankt, das ist der höchste der letzten drei. */ varies?: true; every: 1 | 3 | 6 | 12; next: string }
/** Wie lange das Geld reicht und was regelmäßig abgeht. `until` ist der letzte Tag, an dem es reicht, `beyond` heißt: länger als ein Jahr. Beides fehlt, solange der Kontostand oder `otherCents` fehlt. */
export interface OutlookRow {
  /** Ob die Umsätze seit dem Start gelesen sind. Ohne sie gibt es weder Kosten noch Vorschau. */ read: boolean;
  /** Alles auf den verbundenen Bankkonten zusammen und der Tag, an dem Lexware das gezeigt hat. */ money?: { cents: number; day: string };
  until?: string; beyond?: true; /** Was am Tag danach nicht mehr bezahlt werden könnte. */ next?: string;
  /** Wenn alle offenen Rechnungen pünktlich bezahlt werden. */ paid?: { cents: number; until?: string };
  costs: CostRow[]; /** Die festen Kosten auf den Monat umgelegt. */ monthlyCents: number; /** Was sonst in einem üblichen Monat abgeht. Fehlt, solange kein ganzer Monat in den Umsätzen steht. Dann gibt es auch keine Vorschau. */ otherCents?: number; /** Rechnungen und Steuern, die noch zu bezahlen sind. */ dueCents: number;
}
/** Die Datei für die Steuerkanzlei. `expected` zählt die gebuchten Belege des Monats. */
export interface ExportRow { month: string; files: string[]; count: number; expected: number }
export interface InvoiceRow { id: string; customer: string; number?: string; due?: string; openCents: number; grossCents: number; daysOverdue: number; /** Schon auf dem Konto, der Rechnung in Lexware aber noch nicht zugeordnet. */ receivedCents?: number; /** Der Kunde hat wegen einer Rückgabe weniger gezahlt. Dann fehlt eine Gutschrift und keine Zahlung. */ creditMissing?: true; /** `possible`: Belegritter kann eine Zahlungserinnerung anlegen. `done`: Er hat schon eine angelegt. */ reminder?: 'possible' | 'done' }
/** Wie Belegritter den Satz für eine Rechnung oder ein Angebot verstanden hat. Angelegt wird erst mit dem Ja. */
export interface SalesPreview {
  draft: string; kind: 'invoice' | 'quotation'; customer: string; items: { name: string; description?: string; quantity: number; unit: string; unitCents: number; /** Rabatt nur auf diese Position. */ discountPercent?: number; /** Nur wenn der Beleg mehrere Steuersätze hat. */ taxPercent?: number; cents: number }[];
  /** Rabatt auf die Summe der Positionen. `percent` fehlt bei einem festen Betrag. */ discount?: { percent?: number; cents: number };
  /** Gilt für die Preise der Positionen. `vatfree`: Es wird keine Umsatzsteuer ausgewiesen. */ prices: 'net' | 'gross' | 'vatfree'; /** Die Steuer je Satz. */ taxes: { percent: number; cents: number }[]; /** Den Steuersatz hat niemand genannt, er stammt aus dieser Rechnung. */ taxFrom?: { number: string; percent: number };
  netCents: number; taxCents: number; grossCents: number; date: string; /** Nur bei Rechnungen. */ serviceDay?: string; /** Der letzte Tag, wenn es ein Zeitraum ist. */ serviceUntil?: string; /** Warum keine Umsatzsteuer darauf steht. Fehlt es, setzt Lexware den Hinweis beim Anlegen ein. */ taxNote?: string; /** Wann der Kunde zahlt, so wie es auf dem Beleg steht. Fehlt es, gilt die Einstellung in Lexware. */ terms?: string; /** Den Leistungstag hat niemand genannt, er ist angenommen. */ serviceAssumed?: true; validUntil?: string;
  /** Eigene Texte über und unter den Positionen. */ introduction?: string; remark?: string;
}
/** Was im Bericht von PayPal steht. `accounts` sind die Konten in Lexware, die ihre Umsätze nicht selbst holen. */
export interface PaypalPreview { draft: string; from: string; to: string; count: number; inCents: number; outCents: number; feeCents: number; /** Zahlungen in fremder Währung, die er weglässt. */ otherCurrency: number; accounts: string[] }
export interface PaypalImport { draft: string; account: string }
/** `known` standen schon in Lexware. */
export interface PaypalResult { imported: number; known: number }
export interface MonthTotals { count: number; grossCents: number; taxCents: number }
/** Eine Schätzung nach Belegdatum. Negative Umsatzsteuer kommt vom Finanzamt zurück. */
export interface MonthRow { month: string; income: MonthTotals; expenses: MonthTotals; vatCents: number; profitCents: number; reserveCents?: number; incomeTaxPercent?: number; ignored: { unchecked: number; draft: number; voided: number }; /** Was in diesem Monat noch zu klären ist. Leer heißt: nichts gefunden. */ todos: TodoRow[] }
export interface TodoRow { kind: 'takings' | 'running' | 'unchecked' | 'undated' | 'draft' | 'open' | 'unread' | 'missing' | 'outdated'; message: string; items: string[] }
export interface FindingRow { id: string; kind: 'contacts' | 'duplicate' | 'draft' | 'unchecked' | 'old'; message: string; show?: Viewable[] }
export interface TaxShare { incomeTaxPercent: number | null }

/** Die Spracherkennung auf diesem Rechner. `percent` sagt beim Laden, wie viel schon da ist. */
export interface SpeechState { state: 'missing' | 'loading' | 'ready'; percent?: number }
/** Was der Nutzer gesagt hat. Es steht danach im Eingabefeld, abgeschickt ist es noch nicht. */
export interface Heard { text: string }

export type Job =
  | 'loadReading' | 'signIn' | 'checkTariff' | 'checkSubscription'
  | 'uploadReceipts' | 'previewReceipts' | 'bookReceipts'
  | 'fetchFromBank' | 'readTransactions' | 'linkTransactions' | 'searchMail' | 'searchAmazon'
  | 'suggestRules' | 'reviewBookings'
  | 'readMonth' | 'checkBooks' | 'collectBinder' | 'exportMonth';
/** `month` als JJJJ-MM gehört zu `readMonth` und `exportMonth` und nur dazu. Mit `receipt` nimmt `bookReceipts` nur diesen einen Beleg. */
export interface NewJob { job: Job; month?: string | undefined; receipt?: string | undefined; /** Nur diese Belege buchen. */ receipts?: string[] | undefined; /** Diese Umsätze hat der Nutzer vor seinem Ja gelesen, samt dem, was dazu passt. */ seen?: { id: string; message: string }[] | undefined; /** Gehört zu `collectBinder` und nur dazu. */ binder?: BinderWish | undefined }
/** Welche gebuchten Belege in die Mappe sollen. Monate als JJJJ-MM, beide eingeschlossen. Ohne `kind` sind Ausgaben gemeint, `supplier` nennt bei Einnahmen den Kunden. */
export interface BinderWish { from: string; to: string; kind?: 'expenses' | 'income' | 'all' | undefined; category?: string | undefined; supplier?: string | undefined }
/** Die zuletzt angelegte Belegmappe. `expenseCents` zählt bei einer Kategorie nur deren Anteil. Was nicht gesucht war, fehlt. */
export interface BinderRow { folder: string; count: number; expenseCents?: number; incomeCents?: number; withoutFile: string[]; unchecked: number }
/** Was gerade laufen kann: ein Auftrag, das Erledigen einer beantworteten Rückfrage oder eine Runde, die Belegritter von sich aus dreht. */
export type Task = Job | 'answer' | 'round';

/** Worauf sich eine Aussage stützt. Ohne `address` ist es unsere eigene Recherche. `read`: Tag, an dem die Quelle zuletzt gelesen wurde. */
/** `form`: keine Quelle, sondern die Seite, auf der der Nutzer etwas beantragt oder meldet. */
export interface Reference { label: string; address?: string; read: string; form?: true }
/** Eine Nachricht im Gespräch. `items` sind einzelne Zeilen darunter, `page` führt zu den Einzelheiten. */
export interface ChatMessage {
  id: number; at: string; by: 'user' | 'ritter'; text: string; items?: string[]; page?: ChatTarget; /** Knöpfe, die Belege und Umsätze öffnen. */ show?: Viewable[];
  /** `running`: arbeitet noch. `waiting`: braucht ein Ja. `interrupted`: Belegritter wurde dabei beendet. `failed`: ging schief, `text` sagt warum. */
  state?: 'running' | 'waiting' | 'accepted' | 'declined' | 'withdrawn' | 'interrupted' | 'failed';
  /** Was das Ja bewirkt, als Beschriftung des Knopfs. */
  yes?: string;
  /** Ein zweites, weiter reichendes Ja, als Beschriftung eines eigenen Knopfs. */
  yesAlso?: string;
  sales?: SalesPreview;
  /** Worauf sich die Antwort stützt, zum Anklicken darunter. */
  sources?: Reference[];
  /** Erklärt die Frage mit dieser `id` und steht deshalb über ihr, obwohl der Satz erst nach ihr kam. */
  ahead?: number;
}
export type ChatTarget = 'questions' | 'receipts' | 'transactions' | 'reports' | 'rules' | 'notes' | 'log' | 'overview' | 'assistant' | 'limit' | 'mail';
/** Der älteste zuerst. `more`: Davor gibt es weitere. `thinking`: Belegritter liest gerade einen Satz. */
export interface ChatPage {
  /** Alle Fragen, die auf ein Ja oder Nein warten, die älteste zuerst, auch wenn sie im Gespräch weit oben stehen. */
  waiting: ChatMessage[]; messages: ChatMessage[]; more: boolean; thinking: boolean; ideas: Idea[] }
/** `also`: Der Nutzer nahm das weiter reichende Ja aus `yesAlso`. */
export interface ChatAnswer { yes: boolean; also?: boolean }
/** Ein Eintrag auf dem Merkzettel, in den Worten des Nutzers. */
export interface FollowUpRow { id: number; day: string; text: string }
export interface NoteRow { id: number; at: string; text: string }

/** Ein Schritt der Automatisierung, so formuliert, dass der Nutzer ihn versteht. */
export interface Step { id: number; at: string; /** Zu welcher Aufgabe er gehört. */ work?: Pick<Work, 'id' | 'by' | 'job' | 'title'>; /** Wo es geschieht: im Lexware-Fenster, über die Schnittstelle von Lexware, auf diesem Rechner oder bei einem KI-Anbieter im Netz. */ channel: 'browser' | 'api' | 'local' | 'cloud'; text: string; /** So viele gleiche ältere Schritte fehlen hier, weil das Handy nur die letzten bekommt. */ more?: number; /** Eine Antwort bleibt aus, und er versucht es weiter. */ waits?: true; state: 'running' | 'done' | 'failed' | /** Erledigt, aber der Nutzer muss etwas entscheiden. */ 'asks' }

/** Eine Aufgabe, die gerade läuft oder ansteht. In Lexware ist immer nur eine dran, ein Agent denkt daneben. */
export interface Work {
  id: number;
  /** `code`: ein fester Ablauf. `agent`: Hier entscheidet ein Modell über die Schritte. */
  by: 'code' | 'agent';
  /** Bei `code`, was läuft. */ job?: Task;
  /** Worum es geht, wenn `job` das nicht genau genug sagt. */ title?: string;
  /** Bei `agent`, mit welchem Modell. */ model?: string;
  state: 'queued' | 'running'; since: string; stopping?: true;
}

export interface Activity {
  /** Was läuft und was ansteht, in dieser Reihenfolge. */
  works: Work[];
  /** Der Nutzer hat angehalten. Bis er weitermachen lässt, beginnt in Lexware nichts. */
  paused?: true;
  running?: { job: Task; startedAt: string; stopping: boolean };
  /** Die letzten Schritte, der neueste zuletzt. */
  steps: Step[];
  /** Ob gerade ein Lexware-Fenster offen ist, von dem Bilder kommen. */
  browserOpen: boolean;
  /** Was in Lexware gerade gilt: `works`, er arbeitet darin. `yours`, er wartet auf den Nutzer, etwa auf die Anmeldung. */
  lexware?: 'works' | 'yours';
  /** Nur bei der Entwicklung: Gerade wird alles mitgeschnitten. */
  recording?: true;
}

/** Der freie Platz für Lexware in der Oberfläche, in deren eigenen Pixeln. */
export interface Place { x: number; y: number; width: number; height: number }
/** Was dort zu sehen ist. `extra`: Über Lexware liegt eine weitere Seite, etwa ein PDF. */
export interface LexwareShown { host: string; title: string; extra: boolean }
/** Was die Desktop-Hülle der Oberfläche anbietet, als `window.belegritter`. Im Browser und am Handy fehlt es. */
export interface ShellWindow {
  /** Legt das echte Lexware genau auf diesen Platz. `null` nimmt es weg, gearbeitet wird trotzdem weiter. */
  place(place: Place | null): void;
  closeExtra(): void;
  /** Ein Bild davon als Daten-URL, für die Zeit, in der etwas darüberliegen muss. */
  picture(): Promise<string>;
  onLexware(listener: (shown: LexwareShown | null) => void): void;
}

/** Eine Anmerkung zum Mitschnitt. `page` ist die Seite der Oberfläche, auf der sie entstand. */
export interface Remark { text: string; page: string }
export interface UiSeen { did: 'text' | 'click' | 'change' | 'problem'; page: string; /** Beschriftung des Knopfs oder Felds. */ name?: string | undefined; value?: string | undefined; /** Der sichtbare Text der Seite oder der Wortlaut eines Fehlers. */ text?: string | undefined }

export type LiveEvent =
  | { type: 'activity'; activity: Activity }
  /** Ein Bild des Lexware-Fensters als JPEG in Base64. Es zählt nur das letzte. */
  | { type: 'frame'; jpeg: string; width: number; height: number }
  /** Der Nutzer wollte genau das sehen: bitte gleich öffnen. */
  | { type: 'show'; what: Viewable }
  /** Diese Daten bitte neu laden. */
  | { type: 'changed'; what: ('overview' | 'inbox' | 'mail' | 'phones' | 'assistant' | 'receipts' | 'questions' | 'transactions' | 'rules' | 'suggestions' | 'reports' | 'log' | 'chat' | 'notes' | 'followUps')[] };
