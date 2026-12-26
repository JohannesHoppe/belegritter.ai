import { salesTotals, type Discount, type SalesItem } from './salesDraft.ts';

/** Eine Position der Vorlage. */
export interface Position extends SalesItem { taxPercent: number }
export interface Changed { /** So lang wie die Vorlage. Gestrichenes ist `undefined`. */ items: (Position | undefined)[]; /** Neue Positionen, sie kommen ans Ende. */ added: Position[]; discount?: Discount; /** Was anders ist, für den Nutzer. */ said: string[] }

/** Was am Ende dasteht, auch bei verschiedenen Steuersätzen. `net` sagt, ob die Preise ohne Steuer gelten. */
export const positionsTotal = (items: Position[], net: boolean, discount: Discount = {}): number => Math.max(0, salesTotals(items, { type: net ? 'net' : 'gross', percent: 0 }, discount).grossCents);
