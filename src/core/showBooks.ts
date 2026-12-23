import type { Debtor, Finding, MonthReport } from './books.ts';
import { euro } from './decide.ts';

export function showFindings(findings: Finding[]): string {
  return findings.length === 0 ? 'Nichts gefunden, was aufzuräumen wäre.' : findings.map((f) => `- ${f.message}`).join('\n');
}

export function showDebtors(debtors: Debtor[]): string {
  if (debtors.length === 0) return 'Niemand schuldet dir Geld.';
  const total = debtors.reduce((sum, d) => sum + d.openCents, 0);
  const lines = debtors.flatMap((d) => [
    `${d.name || 'Ohne Namen'}: ${euro(d.openCents)}`,
    ...d.invoices.map(({ entry, openCents, daysOverdue }) => {
      const late = daysOverdue === 0 ? 'noch nicht überfällig' : daysOverdue === 1 ? 'seit einem Tag überfällig' : `seit ${daysOverdue} Tagen überfällig`;
      const part = openCents !== entry.grossCents ? ` von ${euro(entry.grossCents)}` : '';
      return `  - ${entry.number ?? 'ohne Nummer'}: ${euro(openCents)}${part}, ${late}`;
    }),
  ]);
  return [`Offen sind zusammen ${euro(total)}.`, ...lines].join('\n');
}

export function showMonth(r: MonthReport): string {
  const ignored = [
    r.ignored.unchecked > 0 && `${r.ignored.unchecked} ungeprüft`, r.ignored.draft > 0 && `${r.ignored.draft} im Entwurf`, r.ignored.voided > 0 && `${r.ignored.voided} storniert`,
  ].filter(Boolean);
  return [
    `Überblick ${r.month.slice(5)}/${r.month.slice(0, 4)}, nach Belegdatum`,
    `Einnahmen: ${euro(r.income.grossCents)} brutto, darin ${euro(r.income.taxCents)} Umsatzsteuer (Belege: ${r.income.count})`,
    `Ausgaben: ${euro(r.expenses.grossCents)} brutto, darin ${euro(r.expenses.taxCents)} Umsatzsteuer (Belege: ${r.expenses.count})`,
    `Einnahmen minus Ausgaben, netto: ${euro(r.profitCents)}`,
    r.vatCents >= 0 ? `Umsatzsteuer ans Finanzamt, geschätzt: ${euro(r.vatCents)}` : `Umsatzsteuer vom Finanzamt zurück, geschätzt: ${euro(-r.vatCents)}`,
    ...(r.reserveCents !== undefined ? [`Zurücklegen, geschätzt: ${euro(r.reserveCents)}`] : []),
    ...(ignored.length > 0 ? [`Nicht mitgezählt: ${ignored.join(', ')}.`] : []),
    'Eine Schätzung, keine Steuerberechnung. Umsätze ohne Beleg fehlen, und jede gezahlte Umsatzsteuer gilt hier als abziehbar.',
  ].join('\n');
}
