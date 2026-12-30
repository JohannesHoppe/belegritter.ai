import { topicNames, topics, type Topic, type TopicName } from './topics.ts';

/** Sie stehen in fast jeder Frage und sagen nichts darüber, worum es geht. */
const filler = new Set('aber als also auch auf aus bei beim bin bis brauche darf dafür damit dann das dass dem den denn der des die dir doch du eigentlich ein eine einem einen einer eines einfach er es für geht gerade gibt habe haben hat ich ihr im immer in ist ja kann kein keine man mehr mein meine meinem meinen meiner mich mir mit muss müssen nach nicht noch nur ob oder sein sich sie sind so soll und uns viel vom von vor wann warum was wegen welche wenn wer werden wie wieso wir wird wo zu zum zur'.split(' '));
/** „Mehrwertsteuer“, „MwSt“ und „Umsatzsteuer“ meinen dasselbe. */
const same: [RegExp, string][] = [[/\bmwst\b|mehrwertsteuer/g, 'umsatzsteuer'], [/\bust\b/g, 'umsatzsteuer'], [/\bafa\b/g, 'abschreibung']];
const plain = (text: string): string => same.reduce((t, [from, to]) => t.replace(from, to), text.normalize('NFC').toLowerCase().replaceAll('ß', 'ss').replace(/versicherungssteuer/g, 'versicherungsteuer')).normalize('NFD').replace(/\p{M}/gu, '');
const wordsOf = (text: string): string[] => [...new Set(plain(text).match(/[\p{L}\d]+/gu) ?? [])];
const fillerPlain = new Set([...filler].map(plain));
const pieces = (word: string): Set<string> => { const w = ` ${word} `; return new Set(Array.from({ length: Math.max(1, w.length - 2) }, (_, i) => w.slice(i, i + 3))); };

interface Indexed { name: TopicName; places: { weight: number; words: { word: string; pieces: Set<string> }[] }[] }
const cut = (text: string) => wordsOf(text).filter((w) => !fillerPlain.has(w)).map((word) => ({ word, pieces: pieces(word) }));
const index: Indexed[] = topicNames.map((name) => {
  const topic: Topic = topics[name];
  return { name, places: [{ weight: 3, words: cut(`${name.replaceAll('_', ' ')} ${topic.title} ${topic.words ?? ''}`) }, { weight: 1, words: cut(topic.text) }] };
});

/** Wie ähnlich zwei Wörter sind, von 0 bis 1. Verzeiht Tippfehler und findet „Bewirtung“ in „Bewirtungsbeleg“. */
function likeness(asked: { word: string; pieces: Set<string> }, found: { word: string; pieces: Set<string> }): number {
  if (asked.word === found.word) return 1;
  const [short, long] = asked.word.length < found.word.length ? [asked.word, found.word] : [found.word, asked.word];
  if (short.length >= 5 && long.includes(short)) return 0.5 + (0.4 * short.length) / long.length;
  if (short.length < 4) return 0;
  const shared = [...asked.pieces].filter((p) => found.pieces.has(p)).length, alike = (2 * shared) / (asked.pieces.size + found.pieces.size);
  return alike >= 0.5 ? alike * 0.8 : 0;
}

/** Sucht unscharf in allen Themen, das passendste zuerst. Leer heißt: Dazu steht nichts da. */
export function searchTopics(question: string, limit = 3): TopicName[] {
  const asked = cut(question);
  const hits = asked.map((a) => index.map(({ places }) => Math.max(...places.map((p) => p.weight * Math.max(0, ...p.words.map((w) => likeness(a, w)))))));
  // Ein Wort, das in vielen Themen steht, hilft beim Unterscheiden wenig.
  const rarity = hits.map((row) => Math.log(1 + index.length / (1 + row.filter((h) => h > 0).length)));
  const scored = index.map(({ name }, i) => ({ name, score: hits.reduce((sum, row, n) => sum + row[i]! * rarity[n]!, 0) })).sort((a, b) => b.score - a.score);
  const best = scored[0]?.score ?? 0;
  return best < 1.5 ? [] : scored.filter((s) => s.score >= best * 0.4).slice(0, limit).map((s) => s.name);
}
