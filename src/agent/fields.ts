import { z } from 'zod';

const isDay = (text: string) => z.iso.date().safeParse(text).success;
/** Ein Tag als `JJJJ-MM-TT`. Welche Tage es gibt, prüft der Code. Das Modell bekommt nur das Format, denn das lange Prüfmuster dazu ginge sonst für jedes dieser Felder mit jeder Nachricht mit. */
export const day = z.string().refine(isDay, 'Kein Tag im Format JJJJ-MM-TT').meta({ format: 'date' });
