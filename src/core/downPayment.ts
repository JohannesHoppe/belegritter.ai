/** Wie hoch der Abschlag sein soll. Prozente beziehen sich auf das Angebot. */
export interface DownPaymentWish { cents?: number; percent?: number; prices?: 'net' | 'gross'; /** Der Nutzer will ihn nicht an ein Angebot hängen. */ free: boolean }
