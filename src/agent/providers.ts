import { createHash } from 'node:crypto';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createMistral } from '@ai-sdk/mistral';
import { createOpenAI } from '@ai-sdk/openai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { APICallError, RetryError, wrapLanguageModel, type LanguageModel, type LanguageModelMiddleware } from 'ai';
import { german } from '../core/day.ts';
import { shiftDay } from '../core/period.ts';
import { explain } from '../core/words.ts';
import { troubleIn, type Trouble } from '../lexware/publicApi.ts';
import { offeredIn, throughPlan } from './chatGptPlan.ts';
import { SignedOut, accessIn } from './chatGptSignIn.ts';
import { NoAnswer, TooLong, costOf, messagesIn, type Asked, type Price } from './ledger.ts';
import { openRouterModels } from './openRouterModels.ts';
import { json, localModel, type Overheard } from './localModel.ts';

type Model = Exclude<LanguageModel, string>;
interface Offered { id: string; name: string; /** In Dollar je Million Token. */ price: Price; /** Was mit den Daten geschieht, wenn es bei diesem Modell anders ist als sonst beim Anbieter. */ data?: string }
interface Connect { key: string; base: string; fetch: typeof fetch }
interface Provider {
  name: string;
  /** Wo er sitzt, wie es im Satz steht: „an OpenAI in den USA“. */
  place: string; /** Für die kleine Flagge daneben. */ country: 'de' | 'fr' | 'us'; /** Der Anbieter sitzt und rechnet in Europa. */ europe?: true;
  /** Die Seite des Anbieters mit dem Vertrag zur Auftragsverarbeitung, gelesen am 27.12.2026. */
  contract: string;
  /** Was mit unserem Gespräch geschieht, dazu unser Tipp. Die Quellen stehen in docs/datenschutz.md. */
  data: string;
  /** Der Nutzer meldet sich dort an, und den Schlüssel bekommt Belegritter von selbst. */
  signIn?: true;
  /** Der Nutzer bezahlt dort ein Abo. Die einzelne Anfrage kostet dann nichts, und wie viele es sein dürfen, bestimmt das Abo. */
  plan?: { usage: string };
  /** Ein paar Wörter unter dem Namen, wenn es ohne neues Guthaben geht. */
  note?: string;
  /** Der Weg zum Schlüssel, je Seite ein Schritt. Knöpfe heißen so wie in der Anleitung des Anbieters. */
  way: { page: string; url: string; text: string }[];
  base: string;
  headers: (key: string) => Record<string, string>;
  /** Kennt der Anbieter keine Abfrage für ein einzelnes Modell, sucht Belegritter es in seiner Liste. */
  listOnly?: true;
  /** Seine Liste sieht jeder, auch ohne Schlüssel. Hier zeigt sich, ob der Schlüssel gilt. */
  keyAt?: string;
  /** Meldet ein Modell, das es nicht mehr gibt, genauso wie einen falschen Schlüssel. */
  hidesModels?: true;
  /** So oft fragt Belegritter, wenn keine brauchbare Antwort kommt. Ohne Angabe wartet er, bis es wieder geht. */
  tries?: number;
  /** Nimmt PDF-Dateien an und kann einen schwer lesbaren Beleg ablesen. */
  readsFiles?: true;
  /** Das erste ist vorausgewählt. */
  models: [Offered, ...Offered[]];
  make: (connect: Connect, model: string) => Model;
}
/** Was bei OpenRouter nichts kostet, endet so. */
const isFree = (model: string) => model.endsWith(':free');
const bearer = (key: string) => ({ authorization: `Bearer ${key}` });
/** In der EU gerechnet kostet Mistral ein Zehntel mehr (https://docs.mistral.ai/inference/regional-inference, gelesen am 26.12.2026). */
const inEurope = ({ input, read, output }: Omit<Price, 'written'>): Price => ({ input: input * 1.1, written: input * 1.1, read: read * 1.1, output: output * 1.1 });
/** Hetzner, STACKIT und Scaleway rechnen in Euro ab. Der Kurs ist absichtlich hoch angesetzt, damit die Notbremse eher zu früh greift. */
const fromEuro = (input: number, output: number, read = input): Price => ({ input: input * 1.25, written: input * 1.25, read: read * 1.25, output: output * 1.25 });

/** Ab dieser Länge kostet eine Anfrage bei Claude Haiku 5.5 fünfmal so viel (https://platform.claude.com/docs/en/about-claude/pricing#long-context-pricing, gelesen am 28.12.2026). */
const haikuLong = { over: 100_000, input: 0.5, written: 1, read: 0.05, output: 2.5 };
/** Bei OpenAI gilt über 272.000 Token für alles der doppelte Preis, für die Ausgabe der anderthalbfache (https://developers.openai.com/api/docs/pricing, gelesen am 28.12.2026). */
const atOpenAi = (price: Omit<Price, 'long'>): Price => ({ ...price, long: { over: 272_000, input: price.input * 2, written: price.written * 2, read: price.read * 2, output: price.output * 1.5 } });

const nothing: Price = { input: 0, written: 0, read: 0, output: 0 };

/** Die Anbieter, die der Nutzer mit einem eigenen Schlüssel oder Abo wählen kann, die europäischen zuerst. Wer hier einen ergänzt, gibt Belegritter ein neues Ziel im Netz: docs/datenschutz.md. */
export const providers = {
  mistral: {
    // Die Adresse für Europa: Gerechnet wird nur in der EU und der EFTA.
    name: 'Mistral', place: 'in Frankreich', country: 'fr', europe: true, contract: 'https://legal.mistral.ai/terms/data-processing-addendum', base: 'https://api.eu.mistral.ai/v1', headers: bearer, readsFiles: true,
    data: 'Mistral rechnet in Europa. Ohne dein Zutun darf Mistral mit unserem Gespräch trainieren. Schalte das dort am besten gleich ab.',
    // https://docs.mistral.ai/admin/billing-usage/billing, …/subscriptions und https://docs.mistral.ai/getting-started/quickstarts/studio/activate-and-generate-api-key, gelesen am 27.12.2026. Ohne Guthaben lässt sich „Pay-as-you-go“ nicht einschalten.
    way: [
      { page: 'Guthaben aufladen', url: 'https://admin.mistral.ai/organization/billing', text: 'Melde dich an oder leg ein Konto an. Hinterlege eine Zahlungsart und wähle „Add credits“. Für den Anfang genügen ein paar Euro.' },
      { page: 'Zugang einschalten', url: 'https://admin.mistral.ai/subscription', text: 'Schalte „Pay-as-you-go“ ein. Dort legst du auch fest, wie viel es im Monat höchstens kosten darf. Unter „Privacy“ schaltest du das Training mit deinen Daten ab.' },
      { page: 'Schlüssel erstellen', url: 'https://console.mistral.ai/api-keys', text: 'Wähle „New key“ und gib ihm einen Namen, etwa Belegritter. Kopiere den Schlüssel und füge ihn hier ein. Mistral zeigt ihn nur einmal.' },
    ],
    // https://docs.mistral.ai/inference/pricing, gelesen am 26.12.2026
    models: [
      { id: 'mistral-large-latest', name: 'Mistral Large', price: inEurope({ input: 0.7, read: 0.07, output: 2.1 }) }, { id: 'mistral-5-flash', name: 'Mistral 5 Flash', price: inEurope({ input: 0.21, read: 0.025, output: 0.6 }) },
    ],
    make: ({ key, base, fetch }, model) => createMistral({ apiKey: key, baseURL: base, fetch })(model),
  },
  /**
   * VORBILD, BITTE NICHT ENTFERNEN. Wir haben hier kein eigenes Konto. Geht etwas nicht mehr, zuerst dort nachsehen, was sich geändert hat:
   * - https://github.com/crmne/ruby_llm/blob/691c9623ef/lib/ruby_llm/providers/hetzner.rb, dazu aufgezeichnete echte Antworten in spec/fixtures/vcr_cassettes/*hetzner* (zuletzt vom 23.12.2026)
   * - https://github.com/anomalyco/models.dev/tree/45cde094fa/providers/hetzner, die Modellliste von OpenCode, die Hetzner selbst pflegt
   * - https://github.com/deepset-ai/haystack-core-integrations/tree/ac624e7754/integrations/hetzner, jede Nacht mit echtem Schlüssel getestet (Workflow hetzner.yml)
   * Angesehen am 28.12.2026.
   */
  hetzner: {
    name: 'Hetzner', place: 'in Deutschland', country: 'de', europe: true, contract: 'https://docs.hetzner.com/general/company-and-policy/data-protection-at-hetzner', base: 'https://inference.hetzner.com/v1', headers: bearer, listOnly: true, hidesModels: true,
    data: 'Laut Hetzner bleibt unser Gespräch in der EU, wird nicht gespeichert und nicht zum Training genutzt.',
    // https://docs.hetzner.com/ai/inference-api/getting-started/creating-an-inference-token, gelesen am 28.12.2026
    way: [
      { page: 'Projekt anlegen', url: 'https://console.hetzner.com/', text: 'Melde dich an oder leg ein Konto an. Wähle dort „New project“, gib ihm einen Namen und öffne es.' },
      { page: 'Schlüssel erstellen', url: 'https://console.hetzner.com/projects', text: 'Wähle links „Inference“ und dann „Create Inference Token“. Unter „Consumption cap“ stellst du ein, was ich im Monat höchstens kosten darf. Nach „Create & Buy now“ und „Click to show“ kopierst du den Schlüssel und fügst ihn hier ein. Hetzner zeigt ihn nur einmal.' },
    ],
    // https://www.hetzner.com/ai/inference-api und https://docs.hetzner.com/ai/inference-api/models/models-and-licences, gelesen am 28.12.2026. Qwen4 35B fehlt, denn laut Hetzner rutschen ihm chinesische Wörter in andere Sprachen.
    models: [
      { id: 'zai-org/GLM-5.3', name: 'GLM 5.3', price: fromEuro(0.63, 2.52, 0.158) }, { id: 'zai-org/GLM-5.3-Flash', name: 'GLM 5.3 Flash', price: fromEuro(0.1, 0.4, 0.025) }, { id: 'Aleph-Alpha/Bienenelfe-1', name: 'Bienenelfe 1', price: fromEuro(0.07, 0.28, 0.018) },
    ],
    make: ({ key, base, fetch }, model) => createOpenAICompatible({ name: 'hetzner', apiKey: key, baseURL: base, supportsStructuredOutputs: true, fetch })(model),
  },
  // VORBILD, BITTE NICHT ENTFERNEN: Adresse und Art des Schlüssels nach https://github.com/BerriAI/litellm/blob/8bcb35a3ed/litellm/llms/openai_like/providers.json, angesehen am 01.01.2027.
  /**
   * VORBILD, BITTE NICHT ENTFERNEN. Wir haben hier kein eigenes Konto. Geht etwas nicht mehr, zuerst dort nachsehen, was sich geändert hat:
   * - https://github.com/deepset-ai/haystack-core-integrations/tree/ac624e7754/integrations/stackit, jede Nacht mit echtem Schlüssel getestet (Workflow stackit.yml)
   * - https://github.com/anomalyco/models.dev/tree/b5bfc14d62/providers/stackit, die Modellliste von OpenCode, auf das STACKIT in seiner eigenen Anleitung verweist
   * Angesehen am 28.12.2026.
   */
  stackit: {
    name: 'STACKIT', place: 'in Deutschland', country: 'de', europe: true, contract: 'https://stackit.com/de/agb/cloud-services', base: 'https://api.openai-compat.model-serving.eu01.onstackit.cloud/v1', headers: bearer, listOnly: true,
    data: 'Laut STACKIT bleibt unser Gespräch in Europa, wird nicht gespeichert und nicht zum Training genutzt.',
    // https://docs.stackit.cloud/platform/customer-accounts/how-tos/create-a-customer-account/ und …/ai-model-serving/getting-started/getting-started-with-shared-models/, gelesen am 28.12.2026
    way: [
      { page: 'Konto anlegen', url: 'https://portal.stackit.cloud/', text: 'STACKIT richtet sich an Firmen und Selbstständige. Halte deine Umsatzsteuer-ID bereit und, falls du eine hast, deine Handelsregisternummer. Du zahlst per Rechnung oder Kreditkarte. Leg danach ein Projekt an.' },
      { page: 'Schlüssel erstellen', url: 'https://portal.stackit.cloud/', text: 'Öffne links „AI Model Serving“ und schalte es ein. Wähle „Create token“, gib ihm einen Namen und bestätige mit „Order fee-based“. Kopiere den Schlüssel und füge ihn hier ein. STACKIT zeigt ihn nur einmal.' },
    ],
    // https://stackit.com/de/produkte/data-ai/stackit-ai-model-serving und https://docs.stackit.cloud/products/data-and-ai/ai-model-serving/basics/available-shared-models/, gelesen am 28.12.2026
    models: [
      { id: 'Qwen/Qwen3.8-27B', name: 'Qwen 3.8', price: fromEuro(0.45, 0.65) }, { id: 'google/gemma-4-31B-it', name: 'Gemma 4', price: fromEuro(0.45, 0.65) }, { id: 'openai/gpt-oss-120b', name: 'GPT-OSS 120B', price: fromEuro(0.45, 0.65) },
      { id: 'Qwen/Qwen3-VL-235B-A22B-Instruct-FP8', name: 'Qwen 3 VL', price: fromEuro(1.5, 1.75) },
    ],
    make: ({ key, base, fetch }, model) => createOpenAICompatible({ name: 'stackit', apiKey: key, baseURL: base, supportsStructuredOutputs: true, fetch })(model),
  },
  scaleway: {
    name: 'Scaleway', place: 'in Frankreich', country: 'fr', europe: true, contract: 'https://www.scaleway.com/en/docs/account/support/download-scaleway-contracts/', base: 'https://api.scaleway.ai/v1', headers: bearer, listOnly: true,
    data: 'Scaleway rechnet in Paris. Laut Scaleway wird unser Gespräch nicht zum Training genutzt und nur gespeichert, um Störungen oder Missbrauch zu klären.',
    // https://www.scaleway.com/en/docs/iam/credentials/create-api-keys/ und …/account/faq/, gelesen am 27.12.2026 in github.com/scaleway/docs-content
    way: [
      { page: 'Konto anlegen', url: 'https://console.scaleway.com/', text: 'Leg ein Firmenkonto an und hinterlege eine Karte. Neue Firmenkonten bekommen von Scaleway 100 € Startguthaben. Wenn du dort auch deine Identität bestätigst, darf ich schneller arbeiten.' },
      { page: 'Schlüssel erstellen', url: 'https://console.scaleway.com/iam/api-keys', text: 'Wähle „Generate API key“ und trag dich selbst als „bearer“ ein. Kopiere den „Secret key“, nicht den „Access key“, und füge ihn hier ein. Scaleway zeigt ihn nur einmal.' },
    ],
    // https://www.scaleway.com/en/pricing/model-as-a-service/, gelesen am 26.12.2026
    models: [
      { id: 'glm-5.3', name: 'GLM 5.3', price: fromEuro(1.8, 5.5) }, { id: 'mistral-medium-3.5-128b', name: 'Mistral Medium 3.5', price: fromEuro(1.5, 7.5) }, { id: 'qwen3.5-397b-a17b', name: 'Qwen 3.5', price: fromEuro(0.6, 3.6) },
    ],
    make: ({ key, base, fetch }, model) => createOpenAICompatible({ name: 'scaleway', apiKey: key, baseURL: base, supportsStructuredOutputs: true, fetch })(model),
  },
  openai: {
    name: 'OpenAI', place: 'in den USA', country: 'us', contract: 'https://openai.com/policies/data-processing-addendum/', base: 'https://api.openai.com/v1', headers: bearer, readsFiles: true,
    data: 'Laut OpenAI wird unser Gespräch nicht zum Training genutzt. OpenAI bewahrt unsere Anfragen eine Zeit lang auf, um Missbrauch zu erkennen.',
    // https://help.openai.com/en/articles/8264644-how-can-i-set-up-prepaid-billing und https://developers.openai.com/api/docs/guides/chatgpt-api-credits, gelesen am 27.12.2026
    way: [
      { page: 'Guthaben aufladen', url: 'https://platform.openai.com/settings/organization/billing/overview', text: 'Melde dich an oder leg ein Konto an. Wähle „Add payment details“ und lade mindestens 5 $ auf. Mit „Use auto-reload“ wird später von selbst nachgekauft. Schalte es aus, wenn du das nicht willst. Hast du ChatGPT Pro oder Business? Dann sieh vorher unter „API credits benefit“ nach, vielleicht bekommst du das Guthaben geschenkt.' },
      { page: 'Schlüssel erstellen', url: 'https://platform.openai.com/api-keys', text: 'Erstelle einen neuen Schlüssel, kopiere ihn und füge ihn hier ein. Vielleicht fragt OpenAI dafür nach deiner Handynummer.' },
    ],
    // https://developers.openai.com/api/docs/pricing, gelesen am 26.12.2026. Beim Zwischenspeichern zählt der höhere der beiden Preise.
    models: [
      { id: 'gpt-6.2-sol', name: 'GPT-6.2 Sol', price: atOpenAi({ input: 2, written: 5, read: 0.1, output: 10 }) }, { id: 'gpt-6.3-astra', name: 'GPT-6.3 Astra', price: atOpenAi({ input: 8, written: 20, read: 0.4, output: 40 }) },
      { id: 'gpt-6-luna', name: 'GPT-6 Luna', price: atOpenAi({ input: 0.1, written: 0.25, read: 0.01, output: 0.5 }) },
    ],
    make: ({ key, base, fetch }, model) => createOpenAI({ apiKey: key, baseURL: base, fetch }).responses(model),
  },
  chatgpt: {
    name: 'ChatGPT', place: 'in den USA', country: 'us', contract: 'https://openai.com/policies/data-processing-addendum/', base: 'https://api.openai.com/v1', headers: (key) => bearer(accessIn(key)), readsFiles: true, listOnly: true, signIn: true, way: [],
    plan: { usage: 'https://chatgpt.com/settings/usage' }, note: 'mit deinem Abo',
    // https://help.openai.com/en/articles/5722486-how-your-data-is-used-to-improve-model-performance, …/7730893-data-controls-faq und https://openai.com/enterprise-privacy/, gelesen am 28.12.2026
    data: 'Hier nutzt du das ChatGPT-Abo, das du schon hast. Ist es ein privates Abo, darf OpenAI mit unserem Gespräch trainieren. Schalte das am besten gleich ab: in ChatGPT unter „Settings“, „Data controls“, „Improve the model for everyone“. Für deine echten Belege empfehle ich ChatGPT Business: Laut OpenAI wird damit nicht trainiert, und nur dort bekommst du den Vertrag zur Auftragsverarbeitung.',
    // Welche Modelle das Abo enthält, weiß erst OpenAI. Fehlt das gewählte, nimmt Belegritter das erste aus dessen Liste.
    models: [{ id: 'gpt-6.2-sol', name: 'GPT-6.2 Sol', price: nothing }, { id: 'gpt-6-luna', name: 'GPT-6 Luna', price: nothing }],
    // Den Zugang setzt `throughPlan` bei jeder Anfrage ein, denn er wechselt jede Stunde.
    make: ({ base, fetch }, model) => createOpenAI({ apiKey: 'abo', baseURL: base, fetch }).responses(model),
  },
  anthropic: {
    name: 'Anthropic', place: 'in den USA', country: 'us', contract: 'https://www.anthropic.com/legal/data-processing-addendum', base: 'https://api.anthropic.com/v1', headers: (key) => ({ 'x-api-key': key, 'anthropic-version': '2023-06-01' }), readsFiles: true,
    data: 'Laut Anthropic wird unser Gespräch nicht zum Training genutzt.',
    // https://support.claude.com/en/articles/8977456-how-do-i-pay-for-my-claude-api-usage, …/17154008-monthly-api-credits-for-max-ultra-and-team-plans und https://platform.claude.com/docs/en/get-api-key, gelesen am 27.12.2026
    way: [
      { page: 'Guthaben aufladen', url: 'https://platform.claude.com/spending/billing', text: 'Melde dich an oder leg ein Konto an. Wähle „Buy credits“. Für den Anfang genügen ein paar Euro. Hast du Claude Max, Ultra oder Team? Dann brauchst du nichts zu kaufen, denn dein Abo enthält jeden Monat Guthaben. Verknüpfe dafür dieses Konto in den Einstellungen von Claude unter „API credits“.' },
      { page: 'Schlüssel erstellen', url: 'https://platform.claude.com/keys/api-keys', text: 'Wähle „Create key“. Wirst du gefragt, wo du den Schlüssel benutzt, nimm „Somewhere else“. Kopiere den Schlüssel und füge ihn hier ein. Anthropic zeigt ihn nur einmal.' },
    ],
    // https://platform.claude.com/docs/en/about-claude/pricing, gelesen am 28.12.2026. Beim Zwischenspeichern zählt der Preis für eine Stunde.
    // Haiku ist vorausgewählt: In `test/e2e/assistent.e2e.ts` löst es fast alles, was Sonnet löst, für etwa ein Zehntel des Geldes (docs/harness.md).
    models: [
      { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', price: { input: 0.1, written: 0.2, read: 0.01, output: 0.5, long: haikuLong } },
      { id: 'claude-sonnet-5-6', name: 'Claude Sonnet 5.6', price: { input: 2, written: 4, read: 0.1, output: 10 } }, { id: 'claude-opus-5-6', name: 'Claude Opus 5.6', price: { input: 4, written: 8, read: 0.2, output: 20 } },
    ],
    make: ({ key, base, fetch }, model) => createAnthropic({ apiKey: key, baseURL: base, fetch: evenUnbound(fetch) })(model),
  },
  google: {
    name: 'Google', place: 'in den USA', country: 'us', contract: 'https://business.safety.google/processorterms/', base: 'https://generativelanguage.googleapis.com/v1beta', headers: (key) => ({ 'x-goog-api-key': key }), readsFiles: true,
    data: 'Laut Google wird unser Gespräch nicht genutzt, um Produkte zu verbessern.',
    // https://aistudio.google.com/docs/billing, …/api-key und …/terms, gelesen am 27.12.2026. In Europa verlangt Google für Programme wie Belegritter den bezahlten Zugang.
    way: [
      { page: 'Abrechnung einschalten', url: 'https://aistudio.google.com/projects', text: 'Melde dich mit deinem Google-Konto an. Wähle bei deinem Projekt „Set up billing“ und lade Guthaben auf, meist mindestens 5 $. Der kostenlose Zugang genügt nicht: In Europa verlangt Google für Programme wie mich den bezahlten Zugang.' },
      { page: 'Schlüssel holen', url: 'https://aistudio.google.com/api-keys', text: 'Nimm den Schlüssel dieses Projekts oder wähle „Create API key“. Kopiere ihn und füge ihn hier ein. Ein neuer Schlüssel gilt manchmal erst nach einer Minute.' },
    ],
    // https://aistudio.google.com/docs/pricing, gelesen am 26.12.2026. Ab dem 12.01.2027 kostet das Zwischenspeichern ein Viertel mehr als die Eingabe.
    models: [
      { id: 'gemini-helium', name: 'Gemini Helium', price: { input: 1.5, written: 1.875, read: 0.075, output: 7.5 } }, { id: 'gemini-4-neon', name: 'Gemini Neon', price: { input: 3, written: 3.75, read: 0.15, output: 15 } },
      { id: 'gemini-4-carbon', name: 'Gemini Carbon', price: { input: 4, written: 5, read: 0.2, output: 20 } },
    ],
    make: ({ key, base, fetch }, model) => createGoogleGenerativeAI({ apiKey: key, baseURL: base, fetch })(model),
  },
  openrouter: {
    name: 'OpenRouter', place: 'in den USA', country: 'us', contract: 'https://openrouter.ai/data-processing-agreement', base: 'https://openrouter.ai/api/v1', headers: bearer, listOnly: true, keyAt: '/key', signIn: true, way: [],
    note: 'kostenlos testen',
    // Jeder Versuch kann vom Tageslimit der kostenlosen Anfragen abgehen. Und bei jedem probiert OpenRouter von selbst schon andere Firmen und Modelle durch.
    tries: 3,
    data: 'OpenRouter gibt unser Gespräch an eine Firma weiter, bei der das Modell läuft. Ich bitte OpenRouter, nur Firmen zu nehmen, die es nicht sammeln und nicht damit trainieren.',
    // https://openrouter.ai/api/v1/models, gelesen am 27.12.2026. Zum Kennenlernen soll niemand Geld ausgeben müssen, deshalb steht das kostenlose vorn.
    models: [
      { id: openRouterModels.free, name: 'Kostenlos, meist Nemotron 3.5', price: nothing, data: 'Das kostet nichts und reicht für ein paar Aufträge am Tag. Die Firma dahinter kann unser Gespräch aufbewahren und damit trainieren. Für den Übungsbetrieb ist das kein Problem. Für deine echten Belege empfehle ich ein bezahltes Modell oder eine KI aus Europa.' },
      { id: openRouterModels.paid.sol, name: 'GPT-6.2 Sol', price: { input: 2, written: 2.5, read: 0.1, output: 10 } }, { id: openRouterModels.paid.mistral, name: 'Mistral Large', price: { input: 0.7, written: 0.7, read: 0.07, output: 2.1 } },
      { id: openRouterModels.paid.luna, name: 'GPT-6 Luna', price: { input: 0.1, written: 0.125, read: 0.01, output: 0.5 } },
    ],
    make: ({ key, base, fetch }, model) => createOpenAICompatible({
      name: 'openrouter', apiKey: key, baseURL: base, supportsStructuredOutputs: true, fetch,
      // https://openrouter.ai/docs/guides/routing/provider-selection: „deny“ schließt Firmen aus, die Eingaben sammeln. Kostenlose Modelle gäbe es damit kaum.
      transformRequestBody: (body) => (isFree(model) ? { ...body, models: [model, ...openRouterModels.instead.filter((other) => other !== model)] } : { ...body, provider: { data_collection: 'deny' } }),
    })(model),
  },
} satisfies Record<string, Provider>;

export type CloudId = keyof typeof providers;
export const cloudIds = Object.keys(providers) as CloudId[];
export const providerOf = (id: CloudId): Provider => providers[id];

/** Womit der Assistent denkt. `key` ist der Schlüssel des Nutzers, `at` die Adresse des Modells auf diesem Rechner. */
export type Mind = { model: string } & ({ provider: CloudId; key: string } | { provider: 'local'; at: string });
/** Wie Belegritter darüber spricht: „mit GPT-6.2 Sol bei OpenAI“, „an OpenAI schicken“. */
export interface MindName { model: string; company: string; local?: true }

export function nameOf(mind: Mind): MindName {
  if (mind.provider === 'local') return { model: mind.model.replace(/^belegritter-/, '').replace(/:latest$/, ''), company: 'dieser Rechner', local: true };
  const { name, models } = providerOf(mind.provider);
  return { model: models.find((m) => m.id === mind.model)?.name ?? mind.model, company: name };
}
export const hostOf = (mind: Mind): string => new URL(mind.provider === 'local' ? mind.at : providerOf(mind.provider).base).hostname;
export const readsFiles = (mind: Mind): boolean => mind.provider !== 'local' && providerOf(mind.provider).readsFiles === true;
/** Ein Modell auf dem eigenen Rechner hat neben allen Werkzeugen kaum noch Platz für das Gespräch, siehe `areas.ts`. */
export const wantsFewTools = (mind: Mind): boolean => mind.provider === 'local';
export const priceOf = (mind: Mind): Price | undefined => (mind.provider === 'local' ? undefined : providerOf(mind.provider).models.find((m) => m.id === mind.model)?.price);

/** Der Anbieter ist überlastet oder gestört. Die Antwort bleibt dabei, falls auch Warten nicht hilft. */
class Unavailable extends Error {
  readonly response: Response;
  /** So lange bittet der Anbieter zu warten. */
  readonly waitMs: number | undefined;
  constructor(response: Response, waitMs?: number) { super(`Antwort ${response.status}`); this.response = response; this.waitMs = waitMs; }
}
/** Fragt so lange, bis eine Antwort kommt oder die Geduld endet. */
export type Steadily = <T>(ask: () => Promise<T>, troubleOf: (error: unknown) => Trouble | undefined, waitOf?: (error: unknown) => number | undefined, tries?: number) => Promise<T>;
const waitOf = (error: unknown) => (error instanceof Unavailable ? error.waitMs : undefined);
/** „5h18m24s“ oder „19104s“ in Millisekunden. */
const spanOf = (text: string): number => [...text.matchAll(/(\d+(?:\.\d+)?)([hms])/g)].reduce((sum, [, count, unit]) => sum + Number(count) * (unit === 'h' ? 3_600_000 : unit === 'm' ? 60_000 : 1000), 0);
/**
 * Wie lange der Anbieter bittet zu warten. Die Angabe kommt in Sekunden, in Millisekunden oder als Zeitpunkt. Google schreibt sie nicht in den Kopf, sondern als `"retryDelay": "17s"` oder „Please retry in 5h18m24s“ in den Text.
 * VORBILD, BITTE NICHT ENTFERNEN: https://github.com/anomalyco/opencode/blob/a42817e949/packages/ai/src/provider-error.ts, angesehen am 01.01.2027, und https://github.com/anomalyco/opencode/blob/1bee8efe16/packages/ai/src/route/executor.ts, angesehen am 01.01.2027, sowie …/packages/core/src/plugin/provider/google-ai-plan.ts, angesehen am 29.12.2026.
 * Den Satz von Anthropic zum erreichten Ausgabenlimit („You will regain access on 2027-01-01 at 00:00 UTC.“) haben wir am 29.12.2026 selbst bekommen.
 */
function askedToWait(headers: Headers, text = ''): number | undefined {
  const until = /regain access on (\d{4}-\d\d-\d\d) at (\d\d:\d\d) UTC/.exec(text), span = /"retryDelay":\s*"([\d.hms]+)"/.exec(text)?.[1] ?? /retry in ((?:\d+(?:\.\d+)?[hms])+)/i.exec(text)?.[1];
  const exact = Number(headers.get('retry-after-ms')), given = headers.get('retry-after'), reset = Number(headers.get('x-ratelimit-reset'));
  const ms = until ? Date.parse(`${until[1]}T${until[2]}:00Z`) - Date.now() : exact > 0 ? exact
    : given ? Number.isFinite(Number(given)) ? Number(given) * 1000 : Date.parse(given) - Date.now()
    : span ? spanOf(span)
    // OpenRouter nennt beim Tageslimit nur den Zeitpunkt, in Millisekunden seit 1970. Bei anderen bedeutet die Zeile etwas anderes, dort ist die Zahl klein.
    : reset - Date.now();
  return ms > 0 ? ms : undefined;
}
const troubleOf = (error: unknown): Trouble | undefined => (error instanceof Unavailable ? 'cloud' : troubleIn(error) === 'offline' ? 'offline' : troubleIn(error) && 'cloud');

/**
 * Misslingt eine Anfrage erst unterwegs, meldet OpenRouter trotzdem 200, und der Fehler steht nur im Text: https://openrouter.ai/docs/api/reference/errors-and-debugging, gelesen am 28.12.2026.
 * Zurück kommt der Status, der dazu gehört hätte.
 */
function trueStatus(status: number, answered: unknown): number {
  if (status !== 200) return status;
  const { error, choices } = (typeof answered === 'object' && answered !== null ? answered : {}) as { error?: { code?: unknown } | null; choices?: { finish_reason?: unknown; error?: { code?: unknown } | null }[] };
  const first = Array.isArray(choices) ? choices[0] : undefined;
  if (first && !first.error && first.finish_reason !== 'error') return status;
  const code = Number((first?.error ?? error)?.code);
  return code >= 400 && code <= 599 ? code : 502;
}

/** Hält fest, was hinausgeht und was es kostet. `begin` wirft, wenn nichts mehr hinausgehen darf. */
export interface Ledger { begin(sent: string[]): number; finish(id: number, cost: number): void; /** Bricht ab, sobald der Nutzer den Anbieter wechselt oder trennt, auch mitten im Warten auf den nächsten Versuch. */ signal?: AbortSignal; /** Der Zugang, der gerade gilt, wenn er beim Anbieter immer wieder abläuft. */ key?: () => Promise<string> }

/** Der Anbieter nimmt den Schlüssel nicht an. */
export class KeyRefused extends Error {}

/** Fragt den Anbieter nur nach dem Modell. Das kostet nichts, verrät nichts und zeigt, ob der Schlüssel gilt. Zurück kommt das Modell, mit dem es losgehen kann. */
export async function checkMind(mind: Mind & { provider: CloudId }, load: typeof fetch = fetch): Promise<string> {
  const { name, base, headers, listOnly, keyAt, models, plan } = providerOf(mind.provider);
  const modelsAt = `/models${listOnly ? '' : `/${encodeURIComponent(mind.model)}`}`;
  const get = (at: string) => load(`${base}${at}`, { headers: headers(mind.key), redirect: 'error', signal: AbortSignal.timeout(20_000) }).catch((error: unknown) => {
    throw new Error(troubleIn(error) || error instanceof DOMException ? `Ich erreiche ${name} nicht. Prüf bitte deine Internetverbindung.` : explain(error), { cause: error });
  });
  let answer = await get(keyAt ?? modelsAt);
  if (keyAt && answer.ok) answer = await get(modelsAt);
  const { status } = answer, unknown = `Das Modell „${models.find((m) => m.id === mind.model)?.name ?? mind.model}“ gibt es für deinen Schlüssel bei ${name} nicht. Nimm bitte ein anderes.`;
  // Google antwortet auf einen falschen Schlüssel mit 400.
  if ([400, 401, 403].includes(status)) throw new KeyRefused(`${name} kennt diesen Schlüssel nicht. Kopiere ihn bitte noch einmal vollständig, oder erstelle einen neuen.`);
  if (status === 404) throw new Error(unknown);
  if (status !== 200) throw new Error(`${name} antwortet gerade nicht richtig. Versuch es bitte in ein paar Minuten noch einmal.`);
  if (plan) {
    const offered = offeredIn(await answer.json()), model = offered.includes(mind.model) ? mind.model : offered[0];
    if (!model) throw new Error(`Mit deinem Konto bei ${name} kann ich gerade kein Modell benutzen. Nimm bitte einen anderen Anbieter.`);
    return model;
  }
  if (listOnly) {
    const list = await answer.json() as { data?: { id?: unknown }[] };
    if (!list.data?.some((m) => m.id === mind.model)) throw new Error(unknown);
  }
  return mind.model;
}

/** Länger denkt kein Modell an einer Antwort. Danach ist die Verbindung tot, auch wenn sie niemand beendet hat. */
const longestAnswerMs = 5 * 60_000;

/** Gewartet wird bei jeder einzelnen Anfrage. So denkt der Assistent danach dort weiter, wo er war, und benutzt kein Werkzeug ein zweites Mal. */
const patiently = (steadily: Steadily, overhear?: Overheard, tries?: number, load: typeof fetch = (...asked) => fetch(...asked)): typeof fetch => async (input, init) => {
  const asked = json(init?.body), ask = async () => {
    const began = Date.now(), limit = AbortSignal.timeout(longestAnswerMs);
    try {
      const response = await load(input, { ...init, redirect: 'error', signal: init?.signal ? AbortSignal.any([init.signal, limit]) : limit });
      // Erst mit dem letzten Zeichen ist die Antwort da. Vorher kann die Verbindung noch abbrechen.
      const text = await response.text(), answered = json(text), status = tries ? trueStatus(response.status, answered) : response.status;
      overhear?.({ asked, answered, status, ms: Date.now() - began });
      const whole = new Response(text, { status, headers: ['content-type', 'retry-after', 'retry-after-ms', 'x-ratelimit-reset'].flatMap((name): [string, string][] => { const value = response.headers.get(name); return value ? [[name, value]] : []; }) });
      // Gegen leeres Guthaben und ein erreichtes Ausgabenlimit hilft kein Warten.
      if ((status === 429 && !outOfMoney(text) && !overLimit(text)) || status >= 500) throw new Unavailable(whole, askedToWait(response.headers, text));
      return whole;
    } catch (error) {
      if (!(error instanceof Unavailable)) overhear?.({ asked, answered: error, ms: Date.now() - began });
      throw error;
    }
  };
  // Ist die Frist des Aufrufers um, hilft kein neuer Versuch.
  try { return await steadily(ask, (error) => (init?.signal?.aborted ? undefined : troubleOf(error)), waitOf, tries); } catch (error) {
    if (error instanceof Unavailable) return error.response;
    throw error;
  }
};
/**
 * Bei Sonnet und Opus schickt das Paket eine Kennung für Vorabfunktionen mit, und die kann Anthropic abschalten. Das Programm erneuert sich nicht von selbst, deshalb fragt es dann einmal ohne die Kennung und ohne frühere Gedanken nach. Ebenso, wenn Anthropic einen Gedanken ablehnt, weil sich davor etwas geändert hat.
 * https://platform.claude.com/docs/en/build-with-claude/preserved-thinking/prefix-checks, gelesen am 31.12.2026: Alle Gedanken wegzulassen ist erlaubt, einzelne mittendrin nicht.
 */
function evenUnbound(load: typeof fetch): typeof fetch {
  return async (input, init) => {
    const response = await load(input, init);
    if (response.status !== 400 || !/thinking-binding-controls|block_binding: Extra inputs/.test(await response.clone().text())) return response;
    const { thinking, messages = [], ...rest } = json(init?.body) as { thinking?: Record<string, unknown>; messages?: { content: unknown }[] }, { block_binding: _, ...plain } = thinking ?? {};
    const forgotten = messages.map((m) => (Array.isArray(m.content) ? { ...m, content: (m.content as { type: string }[]).filter(({ type }) => type !== 'thinking' && type !== 'redacted_thinking') } : m)).filter((m) => !Array.isArray(m.content) || m.content.length > 0);
    const headers = new Headers(init?.headers), others = (headers.get('anthropic-beta') ?? '').split(',').map((name) => name.trim()).filter((name) => name && !name.startsWith('thinking-binding-controls'));
    if (others.length > 0) headers.set('anthropic-beta', others.join(',')); else headers.delete('anthropic-beta');
    return load(input, { ...init, headers, body: JSON.stringify({ ...rest, ...(thinking ? { thinking: plain } : {}), messages: forgotten }) });
  };
}
const outOfMoney = (text = '') => /insufficient_quota|credit_balance_exhausted|credit balance is too low/.test(text);
/** Das Limit, das der Nutzer oder der Anbieter für die Ausgaben gesetzt hat. OpenAI, Anthropic und Hetzner melden es mit demselben Status wie zu viele Anfragen, OpenAI dazu noch als leeres Guthaben. */
const overLimit = (text = '') => /_(?:spend|usage)_limit_exceeded|(?:contract|enforced)_spend_limit_reached|reached your (?:specified )?(?:workspace )?API usage limits|ResourceExhausted - token limit exceeded/.test(text);

/** Das kostenlose Modell ist für alle überlaufen. Sonst ist das eigene Kontingent aufgebraucht. */
const crowded = (text = '') => /rate-limited upstream|upstream_provider/.test(text);

/**
 * Wie die Anbieter sagen, dass eine Anfrage nicht mehr in ihr Gedächtnis passt.
 * VORBILD, BITTE NICHT ENTFERNEN: Die Sätze stammen aus https://github.com/anomalyco/opencode/blob/a42817e949/packages/ai/src/provider-error.ts, angesehen am 01.01.2027. Kommt ein neuer Anbieter oder ein neuer Satz dazu, dort zuerst nachsehen.
 */
const tooLong = (text = '') => /prompt is too long|exceeds the context window|maximum context length|input token count.*exceeds the maximum|exceeds the available context size|greater than the context length|context[_ ]length[_ ]exceeded|model_context_window_exceeded|prompt (?:too long|exceeds max length)|input length.*exceeds.*context length|too large for model with \d+/i.test(text);

/** Kürzer ist nur eine Pause zwischen zwei Anfragen. Manche Anbieter nennen sie auch dann, wenn das Limit erst viel später neu beginnt. */
const realWaitMs = 5 * 60_000;
/** Länger als einen Monat läuft kein Limit. Steht das da, ist die Angabe falsch. */
const longestWaitMs = 32 * 24 * 3_600_000;

/** Wann es weitergeht, in der Uhrzeit dieses Rechners. Ohne brauchbare Angabe nichts. */
export function againAt(waitMs: number | undefined, now = new Date()): string | undefined {
  if (waitMs === undefined || waitMs > longestWaitMs) return undefined;
  // Auf die volle Minute aufgerundet, sonst käme er ein paar Sekunden zu früh.
  const then = new Date(Math.ceil((now.getTime() + waitMs) / 60_000) * 60_000), dayOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const day = dayOf(then), today = dayOf(now);
  return `Weiter geht es ${day === today ? '' : day === shiftDay(today, 1) ? 'morgen ' : `am ${german(day)} `}um ${then.getHours()}:${String(then.getMinutes()).padStart(2, '0')} Uhr.`;
}

/** Macht aus einem Fehler des Anbieters einen Satz für den Nutzer. */
function explained(error: unknown, mind: Mind): never {
  const { company, model, local } = nameOf(mind), signIn = mind.provider !== 'local' && providerOf(mind.provider).signIn, free = signIn && isFree(mind.model);
  const cause = RetryError.isInstance(error) ? error.lastError : error, plan = mind.provider !== 'local' && providerOf(mind.provider).plan;
  if (cause instanceof SignedOut) throw cause;
  if (cause instanceof DOMException && cause.name === 'TimeoutError') throw new NoAnswer(`${local ? `Die KI „${model}“` : company} hat zu lange nicht geantwortet. Versuch es bitte gleich noch einmal.`, { cause });
  if (!APICallError.isInstance(cause)) throw error;
  const { statusCode: status, responseBody, responseHeaders } = cause, waitMs = askedToWait(new Headers(responseHeaders), responseBody), later = waitMs !== undefined && waitMs >= realWaitMs ? againAt(waitMs) : undefined;
  if ((status === 400 || status === 413 || status === 422) && tooLong(responseBody)) throw new TooLong(`Unser Gespräch ist für ${local ? `die KI „${model}“` : company} zu lang geworden. Gib mir den Auftrag bitte in kleineren Schritten.`, { cause });
  const why = local ? (status === undefined ? `Die KI auf deinem Rechner antwortet nicht. Starte bitte das Programm, in dem „${model}“ läuft, und versuch es dann noch einmal.` : `Die KI „${model}“ auf deinem Rechner kommt damit nicht zurecht. Wähl in der Übersicht bitte eine andere.`)
    : status === undefined ? `Ich erreiche ${company} nicht. Prüf bitte deine Internetverbindung.` : plan && (status === 429 || overLimit(responseBody)) ? `Dein Abo bei ${company} gibt gerade nicht mehr her. Unter ${plan.usage.replace('https://', '')} siehst du, wann es weitergeht. Dort kannst du auch das Limit für den Belegritter ändern. Sofort weiter geht es mit einem anderen Anbieter.`
    : plan && status === 403 ? `Dein Konto bei ${company} darf ich hier nicht benutzen. Bei einem Firmenkonto muss es vielleicht erst dein Administrator freigeben. Nimm sonst in der Übersicht bitte einen anderen Anbieter.`
    : overLimit(responseBody) ? `Dein Ausgabenlimit bei ${company} ist erreicht. Heb es dort bitte an${later ? `. ${later}` : ', oder warte, bis es neu beginnt.'}` : outOfMoney(responseBody) ? `Dein Guthaben bei ${company} ist aufgebraucht. Lade es dort bitte auf.`
    // Scaleway sperrt mit 423, solange keine Karte hinterlegt ist.
    : status === 402 || status === 423 ? `Bei ${company} fehlt Guthaben oder eine Zahlungsart, oder dein Limit ist erreicht. Sieh dort bitte nach.${later ? ` ${later}` : ''}`
    // Wer bei OpenRouter das Trainieren mit kostenlosen Modellen verbietet, bekommt für sie keinen Anbieter.
    : free && status === 404 ? `Für „${model}“ findet ${company} gerade niemanden. Vielleicht erlaubst du dort unter „Privacy“ keine kostenlosen Modelle, oder es gibt dieses nicht mehr. Nimm sonst in der Übersicht bitte ein anderes.`
    : status === 401 && signIn ? `${company} lässt mich nicht mehr hinein. Wähl es in der Übersicht unter „Modell wechseln“ bitte noch einmal, dann kannst du dich neu anmelden.`
    : status === 401 && mind.provider !== 'local' && providerOf(mind.provider).hidesModels ? `${company} nimmt deinen Schlüssel nicht mehr an, oder es gibt „${model}“ dort nicht mehr. Richte den Assistenten in der Übersicht bitte neu ein.`
    : status === 401 || status === 403 ? `${company} nimmt deinen Schlüssel nicht mehr an. Richte den Assistenten in der Übersicht mit einem neuen Schlüssel ein.`
    : free && status === 429 && crowded(responseBody) ? 'Die kostenlosen Modelle sind gerade überlaufen. Versuch es bitte in ein paar Minuten noch einmal. Sofort weiter geht es mit einem bezahlten Modell.'
    : free && status === 429 ? `Bei ${company} sind deine kostenlosen Anfragen gerade aufgebraucht. ${againAt(waitMs) ?? 'Meistens geht es am nächsten Tag weiter.'} Wenn du nicht warten möchtest, nimm in der Übersicht ein bezahltes Modell.`
    : status === 429 ? `Bei ${company} ist gerade dein Limit erreicht. ${later ? `${later} Sofort weiter geht es mit einem anderen Anbieter.` : 'Versuch es bitte in ein paar Minuten noch einmal.'}` : status >= 500 ? `${company} ist gerade überlastet. Versuch es bitte gleich noch einmal.` : `${company} hat die Anfrage abgelehnt. Sieh dort bitte nach Guthaben und Schlüssel.`;
  // Was bald wieder gehen kann, darf der Nutzer mit einem Knopf wiederholen.
  const passing = !local && (status === undefined || status >= 500 || (status === 429 && !overLimit(responseBody) && !outOfMoney(responseBody) && !(free && !crowded(responseBody))));
  throw passing ? new NoAnswer(why, { cause }) : new Error(why, { cause });
}

type Prompt = Parameters<NonNullable<LanguageModelMiddleware['transformParams']>>[0]['params']['prompt'];
/**
 * Mistral nimmt als Kennung eines Aufrufs nur neun Buchstaben und Ziffern an. Hat vorher eine andere KI gearbeitet, stehen im Gespräch längere. Aufruf und Ergebnis bekommen dieselbe neue.
 * VORBILD, BITTE NICHT ENTFERNEN: https://github.com/anomalyco/opencode/blob/1049305235/packages/ai/src/protocols/utils/mistral-tool-id.ts, angesehen am 01.01.2027.
 */
function asMistralLikes(prompt: Prompt): Prompt {
  const short = <P extends { type: string }>(part: P): P => ('toolCallId' in part && typeof part.toolCallId === 'string' && !/^[A-Za-z0-9]{9}$/.test(part.toolCallId) ? { ...part, toolCallId: createHash('sha256').update(part.toolCallId).digest('hex').slice(0, 9) } : part);
  // Direkt auf ein Ergebnis folgt bei Mistral eine Antwort und kein neuer Satz des Nutzers.
  return prompt.flatMap((m, i) => [
    ...(m.role === 'user' && prompt[i - 1]?.role === 'tool' ? [{ role: 'assistant' as const, content: [{ type: 'text' as const, text: 'Gut.' }] }] : []),
    m.role === 'assistant' ? { ...m, content: m.content.map(short) } : m.role === 'tool' ? { ...m, content: m.content.map(short) } : m,
  ]);
}

/**
 * Das Modell, mit dem der Assistent denkt, bei jedem Anbieter gleich zu benutzen.
 * Schlüssel und Adresse stehen ausdrücklich da: Die Pakete nähmen sonst, was zufällig in der Umgebung steht.
 */
export function thinkingWith(mind: Mind, { ledger, steadily = (ask) => ask(), overhear }: { ledger?: Ledger; steadily?: Steadily; overhear?: Overheard | undefined } = {}): Model {
  const make = (cloud: Mind & { provider: CloudId }) => {
    const { make: made, base, tries, plan } = providerOf(cloud.provider), key = ledger?.key ?? (async () => cloud.key);
    return made({ key: cloud.key, base, fetch: patiently(steadily, overhear, tries, plan && throughPlan((...asked) => fetch(...asked), async () => accessIn(await key()))) }, cloud.model);
  };
  const model = mind.provider === 'local' ? localModel(mind.at, mind.model, overhear) : make(mind);
  return wrapLanguageModel({
    model, middleware: {
      specificationVersion: 'v4',
      transformParams: async ({ params: given }) => {
        const stops = [given.abortSignal, ledger?.signal].filter((s) => s !== undefined), params = stops.length > 0 ? { ...given, abortSignal: AbortSignal.any(stops) } : given;
        // OpenAI bewahrt Antworten sonst zum späteren Abruf auf.
        if (mind.provider === 'openai' || mind.provider === 'chatgpt') return { ...params, providerOptions: { ...params.providerOptions, openai: { ...params.providerOptions?.openai, store: false } } };
        return mind.provider === 'mistral' ? { ...params, prompt: asMistralLikes(params.prompt) } : params;
      },
      wrapGenerate: async ({ doGenerate, params }) => {
        const entry = ledger?.begin(messagesIn(params.prompt as Asked));
        try {
          const result = await doGenerate();
          if (entry !== undefined) ledger?.finish(entry, mind.provider === 'local' ? 0 : costOf(priceOf(mind), result.usage));
          return result;
        } catch (error) { return explained(error, mind); }
      },
    },
  }) as Model;
}

/** Nur bei der Entwicklung: Anbieter, Schlüssel und Modell aus der Umgebung. */
export function fixedMind({ BELEGRITTER_KI: provider = 'anthropic', BELEGRITTER_KI_SCHLUESSEL: key, BELEGRITTER_KI_MODELL: model }: NodeJS.ProcessEnv): Mind | undefined {
  if (!key) return undefined;
  const id = cloudIds.find((c) => c === provider);
  if (!id) throw new Error(`BELEGRITTER_KI kennt nur ${cloudIds.join(', ')}.`);
  return { provider: id, key, model: model ?? providers[id].models[0].id };
}
