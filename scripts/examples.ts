import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { projectFiles, readText } from './files.ts';

/**
 * Sieht nach, ob sich bei den KI-Anbietern etwas geändert hat, ohne dass wir dort ein Konto brauchen: `npm run vorbilder`, vor jeder neuen Version und immer, wenn ein Anbieter plötzlich nicht mehr geht.
 * - Haystack testet seine Anbindungen jede Nacht mit echten Schlüsseln. Ist ein Lauf rot, hat der Anbieter vielleicht etwas geändert.
 * - RubyLLM zeichnet echte Antworten der Anbieter auf. An ihnen lässt sich ablesen, wie eine Antwort gerade aussieht.
 * - Zu jedem Link neben `VORBILD` im Quelltext zeigt er, was dort seitdem geändert wurde.
 * Braucht die angemeldete GitHub-CLI `gh`.
 */
const haystack = 'deepset-ai/haystack-core-integrations', nightly = { Hetzner: 'hetzner', STACKIT: 'stackit', Mistral: 'mistral', OpenRouter: 'openrouter', Anthropic: 'anthropic', Google: 'google_genai' };
const ruby = 'crmne/ruby_llm', recorded = { Hetzner: 'hetzner', OpenAI: 'openai', Mistral: 'mistral', OpenRouter: 'openrouter', Anthropic: 'anthropic', Google: 'gemini' };

const run = promisify(execFile);
const gh = async <T>(path: string): Promise<T> => JSON.parse((await run('gh', ['api', path], { maxBuffer: 50_000_000 })).stdout) as T;
const day = (at: string) => new Date(at).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });

interface Run { conclusion: string | null; created_at: string; html_url: string }
interface Commit { sha: string; html_url: string; commit: { message: string; committer: { date: string } } }

/** Die letzten Nächte eines Anbieters, die neueste zuerst. */
async function nights(name: string, workflow: string): Promise<{ red: boolean; text: string }> {
  const { workflow_runs: runs } = await gh<{ workflow_runs: Run[] }>(`repos/${haystack}/actions/workflows/${workflow}.yml/runs?event=schedule&status=completed&per_page=7`);
  const [last] = runs;
  if (!last) return { red: true, text: `? ${name}: keine nächtlichen Läufe gefunden` };
  const good = runs.filter((r) => r.conclusion === 'success').length, red = last.conclusion !== 'success';
  return { red, text: `${red ? '✖' : '✔'} ${name}: ${day(last.created_at)} ${red ? 'rot' : 'grün'}, ${good} der letzten ${runs.length} Nächte grün${red ? `\n    ${last.html_url}` : ''}` };
}

interface Tree { tree: { path: string; sha: string }[] }

/** Von wann die aufgezeichnete Antwort ist, je Anbieter eine einfache Unterhaltung. */
async function recordings(): Promise<string[]> {
  const folder = (await gh<Tree>(`repos/${ruby}/git/trees/main:spec%2Ffixtures`)).tree.find((t) => t.path === 'vcr_cassettes');
  if (!folder) return ['? Die Aufzeichnungen liegen nicht mehr unter spec/fixtures/vcr_cassettes'];
  const { tree } = await gh<Tree>(`repos/${ruby}/git/trees/${folder.sha}`);
  return Promise.all(Object.entries(recorded).map(async ([name, id]) => {
    const file = tree.find((t) => t.path.startsWith(`chat_basic_chat_functionality_${id}_`) && t.path.includes('can_have_a_basic_conversation'));
    if (!file) return `? ${name}: keine Aufzeichnung gefunden`;
    const { content } = await gh<{ content: string }>(`repos/${ruby}/git/blobs/${file.sha}`);
    const at = /recorded_at: (.+)/.exec(Buffer.from(content, 'base64').toString('utf8'))?.[1];
    return `${name}: ${at ? day(at) : 'ohne Datum'}\n    https://github.com/${ruby}/blob/main/spec/fixtures/vcr_cassettes/${file.path}`;
  }));
}

/** Was an einem Vorbild geändert wurde, seit wir es angesehen haben. */
async function since({ repo, sha, path }: { repo: string; sha: string; path: string }): Promise<string> {
  const seen = await gh<Commit>(`repos/${repo}/commits/${sha}`);
  const newer = (await gh<Commit[]>(`repos/${repo}/commits?path=${encodeURIComponent(path)}&since=${seen.commit.committer.date}&per_page=30`)).filter((c) => c.sha !== seen.sha);
  if (newer.length === 0) return `✔ ${repo}, ${path}: unverändert`;
  return [`! ${repo}, ${path}: ${newer.length === 30 ? 'mindestens 30' : newer.length} neu seit ${day(seen.commit.committer.date)}`, ...newer.map((c) => `    ${day(c.commit.committer.date)} ${c.commit.message.split('\n')[0]}\n      ${c.html_url}`)].join('\n');
}

const links = new Map<string, { repo: string; sha: string; path: string }>();
for (const file of projectFiles().filter((path) => /^src\/.*\.ts$/.test(path))) {
  const text = readText(file) ?? '';
  if (!text.includes('VORBILD')) continue;
  for (const [link, repo, sha, path] of text.matchAll(/https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/(?:blob|tree)\/([0-9a-f]{7,40})\/([\w./-]+[\w-])/g)) links.set(link, { repo: repo!, sha: sha!, path: path! });
}

const [lights, answers, changes] = await Promise.all([
  Promise.all(Object.entries(nightly).map(([name, workflow]) => nights(name, workflow))),
  recordings(),
  Promise.all([...links.values()].map(since)),
]);
console.log(`Nächtliche Tests von Haystack mit echten Schlüsseln:\n${lights.map((l) => l.text).join('\n')}\n\nAufgezeichnete Antworten bei RubyLLM:\n${answers.join('\n')}\n\nVorbilder im Quelltext:\n${changes.sort().join('\n')}`);
if (lights.some((l) => l.red)) process.exitCode = 1;
