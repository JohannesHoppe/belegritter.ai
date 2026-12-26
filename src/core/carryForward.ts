/** Belege, aus denen ein anderer entsteht, und was daraus werden kann. Die Namen sind die der Belegliste von Lexware. */
export type Origin = 'quotation' | 'orderconfirmation' | 'invoice';
export type Target = 'invoice' | 'orderconfirmation' | 'deliverynote';
export const originsOf: Record<Target, Origin[]> = { invoice: ['quotation', 'orderconfirmation'], orderconfirmation: ['quotation'], deliverynote: ['quotation', 'orderconfirmation', 'invoice'] };
