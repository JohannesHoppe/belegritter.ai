/** Regeln auf der Kommandozeile: neu anlegen mit Bestätigung, ansehen, löschen. */
import { mkdir, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { localModel } from './agent/localModel.ts';
import { translateRule } from './agent/translateRule.ts';
import { catalog } from './core/catalog.ts';
import { describeRule } from './core/describeRule.ts';
import type { Rule } from './core/rules.ts';
import { PublicApi } from './lexware/publicApi.ts';
import { readCategories } from './lexware/readBooks.ts';
import { storagePaths } from './settings.ts';
import { RuleStore } from './storage/ruleStore.ts';

const usage = `So geht es:
  npm run regel -- "Neue Regel: Rechnungen von der Telekom sind immer Telekommunikation."
  npm run regel -- liste
  npm run regel -- loeschen 3
Mit --testkonto gelten die Regeln fürs Testkonto.`;

export interface RuleTools {
  store: RuleStore;
  translate: (sentence: string) => Promise<Rule>;
  /** Nur ein ausdrückliches Ja zählt. */
  confirm: (question: string) => Promise<boolean>;
  show: (text: string) => void;
}

export async function handleRule(args: string[], { store, translate, confirm, show }: RuleTools): Promise<void> {
  const [first = '', second = ''] = args;
  if (first === 'liste' && args.length === 1) {
    const rules = store.list();
    return show(rules.length === 0 ? 'Es gibt noch keine Regeln.' : rules.map(({ id, rule }) => `${id}. ${rule.text}\n   ${describeRule(rule)}`).join('\n'));
  }
  if (first === 'loeschen' && args.length === 2) {
    const found = store.list().find((r) => String(r.id) === second);
    if (!found) throw new Error(`Eine Regel ${second} gibt es nicht.`);
    show(`${found.rule.text}\n${describeRule(found.rule)}`);
    if (!(await confirm('Diese Regel löschen?'))) return show('Nichts geändert.');
    store.remove(found.id, found.version);
    return show('Gelöscht.');
  }
  // Ein einzelnes Wort ist eher ein vertippter Befehl als ein Satz.
  if (args.length !== 1 || !first.trim().includes(' ')) throw new Error(usage);

  const rule = await translate(first);
  show(`Du sagst:     ${rule.text}\nIch verstehe: ${describeRule(rule)}`);
  const same = store.list().find((r) => describeRule(r.rule) === describeRule(rule));
  if (same) return show(`Das sagt schon Regel ${same.id}. Nichts geändert.`);
  if (!(await confirm('Stimmt das so?'))) return show('Verworfen. Sag es gern noch einmal mit anderen Worten.');
  show(`Gespeichert als Regel ${store.add(rule).id}.`);
}

if (import.meta.main) {
  const { database: path } = storagePaths(process.argv.includes('--testkonto'));
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const store = new RuleStore(path);
  try {
    store.installDefaults(catalog);
    await handleRule(process.argv.slice(2).filter((a) => a !== '--testkonto'), {
      store, show: console.log,
      translate: async (sentence) => {
        const keyFile = process.env.BELEGRITTER_KEY_FILE;
        if (!keyFile) throw new Error('BELEGRITTER_KEY_FILE nennt die Datei mit deinem API-Schlüssel. Daraus lese ich die Kategorien deines Kontos.');
        const categories = await readCategories(new PublicApi((await readFile(keyFile, 'utf8')).trim()));
        console.log('Einen Moment, das Modell auf deinem Rechner übersetzt den Satz.');
        return translateRule(sentence, categories, localModel(process.env.BELEGRITTER_MODELL_URL ?? 'http://127.0.0.1:11434/v1', process.env.BELEGRITTER_MODELL ?? 'gemma3'));
      },
      confirm: async (question) => {
        const terminal = createInterface({ input: process.stdin, output: process.stdout });
        // Endet die Eingabe ohne Antwort, ist das kein Ja.
        const answer = await Promise.race([terminal.question(`${question} (ja/nein) `), new Promise<string>((resolve) => terminal.once('close', () => resolve('')))]);
        terminal.close();
        return /^(ja|j)$/i.test(answer.trim());
      },
    });
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  } finally {
    store.close();
  }
}
