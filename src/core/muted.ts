import type { Nudge } from './nudges.ts';

/** Was der Belegritter auf Wunsch nicht mehr von sich aus vorschlägt. `tools` sind die Werkzeuge der KI, `nudges` die Fragen, die das Programm selbst stellt. */
export const proposals = {
  erinnerung: { what: 'Zahlungserinnerungen und Mahnungen', tools: ['zahlungserinnerung'], nudges: ['overdue'] },
  rechnung: { what: 'Rechnungen und andere Belege aus Angeboten', tools: ['beleg_weiterfuehren', 'abschlag_berechnen', 'schlussrechnung', 'angebot_beantwortet'], nudges: ['accepted', 'unanswered'] },
  storno: { what: 'Stornos', tools: ['rechnung_stornieren'], nudges: [] },
  gutschrift: { what: 'Gutschriften', tools: ['gutschrift'], nudges: [] },
  ausbuchen: { what: 'das Ausbuchen von Rechnungen', tools: ['forderung_ausbuchen'], nudges: [] },
  verschicken: { what: 'das Fertigstellen und Verschicken von Belegen', tools: ['beleg_verschicken', 'entwurf_fertigstellen'], nudges: [] },
  steuerbeleg: { what: 'Belege für deine Steuervorauszahlungen', tools: [], nudges: ['taxReceipt'] },
  tipps: { what: 'Tipps und Hinweise', tools: [], nudges: [] },
} satisfies Record<string, { what: string; tools: string[]; nudges: Nudge['about'][] }>;
export type Proposal = keyof typeof proposals;
export const proposalNames = Object.keys(proposals) as [Proposal, ...Proposal[]];
export const isProposal = (name: unknown): name is Proposal => typeof name === 'string' && Object.hasOwn(proposals, name);
/** So steht es auf dem Merkzettel. Löscht der Nutzer die Zeile, kommen die Vorschläge wieder. */
export const muteText = (name: Proposal) => `Ich schlage dir ${proposals[name].what} nicht mehr von mir aus vor. Verlangst du es, mache ich es weiterhin.`;
/** Für die KI. Steht an jedem Ergebnis, denn dort hält sie sich zuverlässiger daran als an eine Regel am Anfang. */
export const muteOrder = (muted: readonly Proposal[]) => `Der Nutzer will das nicht angeboten bekommen: ${muted.map((m) => proposals[m].what).join('; ')}. Frag auch nicht ‚Soll ich …?‘ danach und erwähne es nicht. Antworte nur auf das, was er wissen will.`;
export const mutesTool = (muted: readonly Proposal[], tool: string) => muted.some((m) => (proposals[m].tools as string[]).includes(tool));
export const mutesNudge = (muted: readonly Proposal[], about: Nudge['about']) => muted.some((m) => (proposals[m].nudges as string[]).includes(about));
