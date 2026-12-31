import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, InjectionToken, inject } from '@angular/core';
import type {
  AiChoices,
  Answer,
  ApiError,
  AssistantSetup,
  BusinessInfo,
  ChatPage,
  Confirmation,
  DocumentView,
  Inbox,
  MailSetup,
  LogRow,
  Mode,
  NewBusiness,
  NewTaxes,
  TaxInfo,
  TaxNoticeInfo,
  NewMind,
  NewJob,
  FollowUpRow,
  Heard,
  NoteRow,
  Overview,
  PhoneSetup,
  Prompt,
  PaypalImport,
  PaypalPreview,
  PaypalResult,
  QuestionRow,
  Press,
  PressCash,
  PressDeposit,
  PressRelease,
  ReadAgain,
  SendReceipt,
  ReceiptRow,
  Remark,
  UiSeen,
  Reports,
  RuleRow,
  SentRow,
  SentText,
  Sentence,
  Setup,
  SpeechState,
  SuggestionRow,
  TransactionRow,
} from '@protocol';

export const EVENTS_URL = '/api/events';
/** Was die Oberfläche von einem `EventSource` braucht. Auf dem Handy kommen die Ereignisse durch die Leitung zum Rechner. */
export interface EventStream {
  onopen: ((event: Event) => void) | null;
  onmessage: ((message: MessageEvent<string>) => void) | null;
  onerror: ((event: Event) => void) | null;
  readyState: number;
  close(): void;
}

/** Öffnet den Strom der Ereignisse; Tests setzen hier eine Attrappe ein. */
export const EVENT_SOURCE = new InjectionToken<(url: string) => EventStream>('EVENT_SOURCE', {
  providedIn: 'root',
  factory: () => (url) => new EventSource(url),
});

/** Die Schnittstelle aus `src/server/protocol.ts`, eine Methode je Zeile. */
@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);

  readonly setup = () => this.http.get<Setup>('/api/setup');
  readonly connect = (key?: string) => this.http.post<Setup>('/api/setup', key ? { key } : {});

  readonly overview = () => this.http.get<Overview>('/api/overview');
  readonly setMode = (mode: Mode['mode']) => this.http.post<void>('/api/mode', { mode });
  readonly receipts = () => this.http.get<ReceiptRow[]>('/api/receipts');
  readonly document = (id: string) =>
    this.http.get<DocumentView>(`/api/documents/${encodeURIComponent(id)}`);
  readonly documentFile = (id: string, file: number) =>
    this.http.get(`/api/documents/${encodeURIComponent(id)}?file=${file}`, {
      responseType: 'blob',
    });
  readonly mail = () => this.http.get<MailSetup>('/api/mail');
  readonly connectMail = () => this.http.post<MailSetup>('/api/mail', {});
  readonly disconnectMail = () => this.http.delete<MailSetup>('/api/mail');
  readonly phones = () => this.http.get<PhoneSetup>('/api/phones');
  readonly pairPhone = () => this.http.post<PhoneSetup>('/api/phones', {});
  readonly confirmPhone = (number: string) =>
    this.http.post<PhoneSetup>('/api/phones/confirm', { number });
  readonly cancelPhone = () => this.http.delete<PhoneSetup>('/api/phones');
  readonly removePhone = (id: string) =>
    this.http.delete<PhoneSetup>(`/api/phones/${encodeURIComponent(id)}`);
  readonly assistant = () => this.http.get<AssistantSetup>('/api/assistant');
  readonly aiChoices = () => this.http.get<AiChoices>('/api/providers');
  readonly connectAssistant = (mind: NewMind) =>
    this.http.post<AssistantSetup>('/api/assistant', mind);
  /** Antwortet erst, wenn die Anmeldung beim Anbieter vorbei ist. */
  readonly signedIn = () => this.http.get<AssistantSetup>('/api/signin');
  readonly disconnectAssistant = () => this.http.delete<AssistantSetup>('/api/assistant');
  readonly taxes = () => this.http.get<TaxInfo>('/api/taxes');
  readonly readTaxNotice = (file: File) => this.http.post<TaxNoticeInfo>('/api/taxes/draft', file);
  readonly saveTaxes = (taxes: NewTaxes) => this.http.post<TaxInfo>('/api/taxes', taxes);
  readonly business = () => this.http.get<BusinessInfo>('/api/business');
  readonly saveBusiness = (business: NewBusiness) =>
    this.http.post<BusinessInfo>('/api/business', business);
  readonly prompt = () => this.http.get<Prompt>('/api/prompt');
  readonly savePrompt = (text: string) => this.http.post<Prompt>('/api/prompt', { text });
  readonly sentRequests = (before?: number) =>
    this.http.get<SentRow[]>('/api/requests', { params: before === undefined ? {} : { before } });
  readonly sentText = (id: number) => this.http.get<SentText>(`/api/requests/${id}`);
  readonly inbox = () => this.http.get<Inbox>('/api/inbox');
  readonly moveInbox = () => this.http.post<Inbox>('/api/inbox/folder', {});
  readonly addToInbox = (file: File) =>
    this.http.post<Inbox>(`/api/inbox?name=${encodeURIComponent(file.name)}`, file);
  readonly questions = () => this.http.get<QuestionRow[]>('/api/questions');
  readonly transactions = () => this.http.get<TransactionRow[]>('/api/transactions');
  readonly rules = () => this.http.get<RuleRow[]>('/api/rules');
  readonly log = () => this.http.get<LogRow[]>('/api/log');

  readonly answer = (id: number, answer: Answer) =>
    this.http.post<void>(`/api/questions/${id}`, answer);
  readonly readAgain = (id: number) =>
    this.http.post<ReadAgain>(`/api/reading/${id}`, { agreed: true } satisfies SendReceipt);
  readonly confirmTransaction = (id: string, shown: string) =>
    this.http.post<void>(`/api/transactions/${id}`, { shown } satisfies Confirmation);
  readonly bookPrivate = (id: string, shown: string) =>
    this.http.post<void>(`/api/transactions/${id}`, {
      shown,
      asPrivate: true,
    } satisfies Confirmation);
  readonly settleEntry = (id: number, happened: boolean) =>
    this.http.post<void>(`/api/log/${id}`, { happened });
  readonly remind = (id: string) => this.http.post<void>(`/api/reminders/${id}`, {});
  readonly readPaypal = (file: File) => this.http.post<PaypalPreview>('/api/paypal/draft', file);
  readonly importPaypal = (draft: string, account: string) =>
    this.http.post<PaypalResult>('/api/paypal', { draft, account } satisfies PaypalImport);
  readonly signIn = (signIn: boolean) => this.http.post<Setup>('/api/setup', { signIn });
  readonly agree = (url: string) => this.http.post<Setup>('/api/setup', { agree: url });
  readonly practise = (practice: boolean) => this.http.post<Setup>('/api/setup', { practice });
  readonly trustRule = (id: number, autonomous: boolean) =>
    this.http.post<RuleRow>(`/api/rules/${id}`, { autonomous });
  readonly deleteRule = (id: number) => this.http.delete<void>(`/api/rules/${id}`);
  readonly suggestions = () => this.http.get<SuggestionRow[]>('/api/suggestions');
  readonly answerSuggestion = (id: number, accept: boolean) =>
    this.http.post<void>(`/api/suggestions/${id}`, { accept });
  readonly reports = () => this.http.get<Reports>('/api/reports');
  readonly setTaxShare = (incomeTaxPercent: number | null) =>
    this.http.post<void>('/api/reports', { incomeTaxPercent });
  readonly chat = (filter: { before?: number; search?: string } = {}) =>
    this.http.get<ChatPage>('/api/chat', { params: { ...filter } });
  readonly say = (text: string) => this.http.post<void>('/api/chat', { text } satisfies Sentence);
  /** Ein Knopf nennt das Kommando selbst, dafür braucht es keinen Assistenten. */
  readonly press = (press: Press | PressRelease | PressDeposit | PressCash) =>
    this.http.post<void>('/api/chat', press);
  readonly answerChat = (id: number, yes: boolean, also = false) =>
    this.http.post<void>(`/api/chat/${id}`, { yes, ...(also ? { also } : {}) });
  readonly followUps = () => this.http.get<FollowUpRow[]>('/api/followUps');
  readonly deleteFollowUp = (id: number) => this.http.delete<void>(`/api/followUps/${id}`);
  readonly notes = () => this.http.get<NoteRow[]>('/api/notes');
  readonly deleteNote = (id: number) => this.http.delete<void>(`/api/notes/${id}`);
  readonly speech = () => this.http.get<SpeechState>('/api/speech');
  readonly loadSpeech = () => this.http.post<void>('/api/speech/load', {});
  readonly warmSpeech = () => this.http.post<void>('/api/speech/warm', {});
  readonly hear = (sound: Blob) => this.http.post<Heard>('/api/speech', sound);
  readonly ordered = () => this.http.post<void>('/api/subscription', {});
  readonly startJob = (job: NewJob) => this.http.post<void>('/api/jobs', job);
  readonly seen = (seen: UiSeen) => this.http.post<void>('/api/seen', seen);
  readonly remark = (remark: Remark) => this.http.post<void>('/api/remarks', remark);
  readonly pause = () => this.http.post<void>('/api/pause', {});
  readonly resume = () => this.http.post<void>('/api/resume', {});
  /** Verwirft alles oder nur eine Aufgabe. */
  readonly stop = (work?: number) =>
    this.http.post<void>(`/api/stop${work === undefined ? '' : `?work=${work}`}`, {});
}

/** Woran der Server gescheitert ist, soweit er es sagt. */
export function errorCode(error: unknown): string | undefined {
  if (!(error instanceof HttpErrorResponse)) return undefined;
  return (error.error as Partial<ApiError> | null)?.code;
}

/** Der Satz für den Nutzer: der des Servers, sonst einer, der sagt, was zu tun ist. */
export function errorMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0)
      return 'Der Belegritter antwortet gerade nicht. Versuch es gleich noch einmal.';
    const body = error.error as Partial<ApiError> | null;
    if (typeof body?.message === 'string' && body.message) return body.message;
  }
  return 'Das hat nicht geklappt. Versuch es gleich noch einmal.';
}

/** Wie `errorMessage`. Wer eine Datei erwartet, bekommt auch den Fehler als Datei. */
export async function blobMessage(error: unknown): Promise<string> {
  if (!(error instanceof HttpErrorResponse) || !(error.error instanceof Blob))
    return errorMessage(error);
  try {
    const body = JSON.parse(await error.error.text()) as Partial<ApiError>;
    if (typeof body.message === 'string' && body.message) return body.message;
  } catch {
    // Was nicht vom Server kommt, erklärt der allgemeine Satz.
  }
  return 'Die Datei konnte ich nicht laden. Versuch es gleich noch einmal.';
}
