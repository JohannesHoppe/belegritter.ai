/** Worüber sich der Server und die Desktop-Hülle verständigen, wenn Lexware im Fenster des Belegritters steht. */

/** Eine Nachricht in dem Protokoll, mit dem sich Chrome fernsteuern lässt. */
export interface LexwareLine { id?: number; sessionId?: string; method?: string; params?: Record<string, unknown>; result?: unknown; error?: { message: string } }
export type LexwareOrder =
  | { line: number; do: 'open'; profile: string; visible: boolean; /** Nur im Arbeitsspeicher, nichts davon kommt auf die Platte. */ fleeting: boolean }
  | { line: number; do: 'send'; message: LexwareLine }
  | /** `leave` lässt die Seite stehen, `close` nimmt sie mit. */ { line: number; do: 'leave' | 'close' }
  | /** Ob Belegritter gerade darin arbeitet. Dann hält ein Klick des Nutzers ihn an, statt dazwischenzugehen. */ { locked: boolean };
export type LexwareNews =
  | /** Ob dort schon eine Seite stand. */ { line: number; opened: boolean }
  | { line: number; problem: string }
  | { line: number; heard: LexwareLine }
  | { line: number; gone: true }
  | /** Der Nutzer hat hineingeklickt, während gearbeitet wurde. */ { touched: true };

/** Das eine Ende der Leitung, wie Playwright es erwartet. */
export interface Transport { send(message: object): void; close(): void; onmessage?: (message: object) => void; onclose?: (reason?: string) => void }
export interface OpenLine { /** Dort stand schon eine Seite. */ found: boolean; transport: Transport; /** `leave` lässt die Seite stehen, `close` nimmt sie mit. */ end(how: 'leave' | 'close'): Promise<void> }
export type OpenLexware = (profile: string, visible: boolean, fleeting: boolean) => Promise<OpenLine>;
