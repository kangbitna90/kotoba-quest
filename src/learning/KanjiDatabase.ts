export interface KanjiWord {
  word: string;
  reading: string;
  meaning: string;
}

export interface KanjiExample {
  jp: string;
  reading: string;
  ko: string;
}

export interface KanjiEntry {
  id: string;
  char: string;
  on: string[];
  kun: string[];
  meaning: string;
  strokes: number;
  grade?: number;
  words: KanjiWord[];
  example?: KanjiExample;
}

interface KanjiFile {
  version: number;
  level: string;
  kanji: KanjiEntry[];
}

export interface KanjiWordRef {
  kanji: KanjiEntry;
  word: KanjiWord;
}

/**
 * Loads and serves the N5 starter kanji set from public/data/kanji.json.
 * Scenes await `KanjiDatabase.instance.load()` once during boot.
 */
export class KanjiDatabase {
  private static _instance: KanjiDatabase | null = null;

  static get instance(): KanjiDatabase {
    if (!KanjiDatabase._instance) KanjiDatabase._instance = new KanjiDatabase();
    return KanjiDatabase._instance;
  }

  private _entries: KanjiEntry[] = [];
  private _level = 'N5';
  private _loaded = false;
  private _source = '';

  get loaded(): boolean {
    return this._loaded;
  }

  get level(): string {
    return this._level;
  }

  get entries(): readonly KanjiEntry[] {
    return this._entries;
  }

  get source(): string {
    return this._source;
  }

  get chars(): string[] {
    return this._entries.map((k) => k.char);
  }

  async load(url = 'data/kanji.json'): Promise<void> {
    if (this._loaded) return;
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) {
      throw new Error(`한자 데이터를 불러오지 못했습니다 (HTTP ${res.status})`);
    }
    const data = (await res.json()) as KanjiFile;
    if (!data || !Array.isArray(data.kanji) || data.kanji.length < 4) {
      throw new Error('한자 데이터 형식이 올바르지 않습니다.');
    }
    // Light validation: every entry needs a character, readings and words.
    const valid = data.kanji.filter(
      (k) =>
        typeof k.char === 'string' &&
        k.char.length > 0 &&
        Array.isArray(k.on) &&
        Array.isArray(k.kun) &&
        Array.isArray(k.words) &&
        k.words.length > 0,
    );
    if (valid.length < 4) {
      throw new Error('유효한 한자 항목이 부족합니다.');
    }
    this._entries = valid.map((k) => ({ ...k, id: k.id || k.char }));
    this._level = data.level ?? 'N5';
    this._source = url;
    this._loaded = true;
  }

  getById(id: string): KanjiEntry | undefined {
    return this._entries.find((k) => k.id === id || k.char === id);
  }

  getByChar(char: string): KanjiEntry | undefined {
    return this._entries.find((k) => k.char === char);
  }

  allWords(): KanjiWordRef[] {
    const out: KanjiWordRef[] = [];
    for (const kanji of this._entries) {
      for (const word of kanji.words) out.push({ kanji, word });
    }
    return out;
  }

  allOnReadings(): string[] {
    return unique(this._entries.flatMap((k) => k.on));
  }

  allKunReadings(): string[] {
    return unique(this._entries.flatMap((k) => k.kun));
  }

  allMeanings(): string[] {
    return unique(this._entries.map((k) => k.meaning));
  }
}

function unique(values: string[]): string[] {
  return Array.from(new Set(values.filter((v) => v.length > 0)));
}
