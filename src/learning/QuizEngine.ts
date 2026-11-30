import { KanjiDatabase, type KanjiEntry, type KanjiWord } from './KanjiDatabase';

export type QuizType = 'word-reading' | 'word-meaning' | 'kanji-on' | 'kanji-kun' | 'kanji-meaning';

export interface Quiz {
  id: string;
  type: QuizType;
  kanjiId: string;
  char: string;
  prompt: string;
  sub: string;
  answer: string;
  options: string[];
  explanation: string;
  word?: string;
  /** Difficulty weight used for the mastery bonus display. */
  weight: number;
}

const TYPE_LABEL: Record<QuizType, string> = {
  'word-reading': '단어 읽기',
  'word-meaning': '단어 뜻',
  'kanji-on': '음독(音読み)',
  'kanji-kun': '훈독(訓読み)',
  'kanji-meaning': '한자 뜻',
};

/**
 * Builds 4-choice Japanese questions from the N5 kanji set.
 * Low-mastery kanji are picked more often, so the learner keeps seeing what
 * they get wrong (spaced-repetition flavoured weighting).
 */
export class QuizEngine {
  private counter = 0;

  constructor(private readonly db: KanjiDatabase) {}

  get typeLabel(): Record<QuizType, string> {
    return TYPE_LABEL;
  }

  generate(mastery: Record<string, number> = {}, rng: () => number = Math.random): Quiz {
    const entries = this.db.entries as KanjiEntry[];
    const kanji = this.weightedPick(entries, mastery, rng);
    return this.build(kanji, rng);
  }

  /**
   * Builds one quiz about a single kanji — used by the 한자 학당 study view so
   * the learner practises exactly the card they opened.
   */
  generateFor(kanjiId: string, rng: () => number = Math.random): Quiz | null {
    const kanji = this.db.getById(kanjiId);
    if (!kanji) return null;
    return this.build(kanji, rng);
  }

  private build(kanji: KanjiEntry, rng: () => number = Math.random): Quiz {
    const types: QuizType[] = ['word-reading', 'word-reading', 'word-meaning', 'kanji-on', 'kanji-kun', 'kanji-meaning'];
    const type = types[Math.floor(rng() * types.length)] ?? 'word-reading';
    const word: KanjiWord =
      kanji.words[Math.floor(rng() * kanji.words.length)] ?? kanji.words[0];

    this.counter += 1;
    const base = {
      id: `q${Date.now()}-${this.counter}`,
      type,
      kanjiId: kanji.id,
      char: kanji.char,
      weight: 1,
    };

    switch (type) {
      case 'word-reading': {
        const answer = word.reading;
        const pool = this.db.allWords().map((w) => w.word.reading);
        const options = this.options(pool, answer, [...kanji.kun, ...kanji.on, word.word], rng);
        return {
          ...base,
          prompt: word.word,
          sub: '다음 단어의 읽기는?',
          answer,
          options,
          explanation: `${word.word}(${word.reading}) = ${word.meaning}`,
          word: word.word,
        };
      }
      case 'word-meaning': {
        const answer = word.meaning;
        const pool = this.db.allWords().map((w) => w.word.meaning);
        const options = this.options(pool, answer, [], rng);
        return {
          ...base,
          prompt: word.word,
          sub: `다음 단어의 뜻은?  (${word.reading})`,
          answer,
          options,
          explanation: `${word.word}(${word.reading}) = ${word.meaning}`,
          word: word.word,
        };
      }
      case 'kanji-on': {
        const answer = kanji.on[Math.floor(rng() * kanji.on.length)] ?? kanji.on[0];
        const pool = this.db.allOnReadings();
        const options = this.options(pool, answer, kanji.on, rng);
        return {
          ...base,
          prompt: kanji.char,
          sub: `${kanji.char}의 음독(音読み)은?`,
          answer,
          options,
          explanation: `${kanji.char} — 음독 ${kanji.on.join('・')} / 훈독 ${kanji.kun.join('・')} / 뜻: ${kanji.meaning}`,
        };
      }
      case 'kanji-kun': {
        const answer = kanji.kun[Math.floor(rng() * kanji.kun.length)] ?? kanji.kun[0];
        const pool = this.db.allKunReadings();
        const options = this.options(pool, answer, kanji.kun, rng);
        return {
          ...base,
          prompt: kanji.char,
          sub: `${kanji.char}의 훈독(訓読み)은?`,
          answer,
          options,
          explanation: `${kanji.char} — 훈독 ${kanji.kun.join('・')} / 음독 ${kanji.on.join('・')} / 뜻: ${kanji.meaning}`,
        };
      }
      case 'kanji-meaning':
      default: {
        const answer = kanji.meaning;
        const pool = this.db.allMeanings();
        const options = this.options(pool, answer, [], rng);
        return {
          ...base,
          prompt: kanji.char,
          sub: `${kanji.char}의 뜻은?`,
          answer,
          options,
          explanation: `${kanji.char} = ${kanji.meaning} (음독 ${kanji.on.join('・')})`,
        };
      }
    }
  }

  private weightedPick(entries: KanjiEntry[], mastery: Record<string, number>, rng: () => number): KanjiEntry {
    const weights = entries.map((k) => {
      const m = mastery[k.char] ?? 0;
      return 1 + (1 - Math.min(100, Math.max(0, m)) / 100) * 2.4;
    });
    const total = weights.reduce((a, b) => a + b, 0);
    let roll = rng() * total;
    for (let i = 0; i < entries.length; i++) {
      roll -= weights[i];
      if (roll <= 0) return entries[i];
    }
    return entries[entries.length - 1];
  }

  private options(pool: string[], answer: string, exclude: string[], rng: () => number): string[] {
    const banned = new Set<string>([answer, ...exclude]);
    const candidates: string[] = [];
    for (const value of shuffle([...new Set(pool)], rng)) {
      if (banned.has(value)) continue;
      if (candidates.includes(value)) continue;
      candidates.push(value);
      if (candidates.length >= 3) break;
    }
    // Extremely small data sets: pad from the reading/meaning pools.
    if (candidates.length < 3) {
      for (const value of shuffle([...this.db.allKunReadings(), ...this.db.allOnReadings(), ...this.db.allMeanings()], rng)) {
        if (banned.has(value) || candidates.includes(value)) continue;
        candidates.push(value);
        if (candidates.length >= 3) break;
      }
    }
    return shuffle([answer, ...candidates.slice(0, 3)], rng);
  }
}

export function shuffle<T>(values: T[], rng: () => number = Math.random): T[] {
  const arr = [...values];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
