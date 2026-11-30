import { CLASSES, SAVE_VERSION, type ClassId, type GameData, type PlayerState } from './CharacterSystem';

const STORAGE_KEY = 'kotoba-quest:save:v1';

function num(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function isClassId(value: unknown): value is ClassId {
  return typeof value === 'string' && CLASSES.some((c) => c.id === value);
}

/**
 * localStorage persistence for KOTOBA QUEST.
 * A malformed save never throws: the record is dropped and the title screen
 * simply offers a fresh start.
 */
export class SaveSystem {
  static readonly key = STORAGE_KEY;

  static save(data: GameData | null): boolean {
    if (!data) return false;
    try {
      data.updatedAt = Date.now();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      return true;
    } catch {
      return false;
    }
  }

  static load(): GameData | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      return SaveSystem.sanitize(JSON.parse(raw));
    } catch {
      return null;
    }
  }

  static hasSave(): boolean {
    return SaveSystem.load() !== null;
  }

  static clear(): void {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }

  static sanitize(raw: unknown): GameData | null {
    if (!raw || typeof raw !== 'object') return null;
    const obj = raw as Record<string, unknown>;
    const playerRaw = obj.player as Record<string, unknown> | undefined;
    if (!playerRaw) return null;
    if (!isClassId(playerRaw.classId)) return null;

    const cls = CLASSES.find((c) => c.id === playerRaw.classId)!;
    const maxHp = num(playerRaw.maxHp, cls.base.hp);
    const maxMp = num(playerRaw.maxMp, cls.base.mp);

    const player: PlayerState = {
      classId: cls.id,
      level: Math.max(1, num(playerRaw.level, 1)),
      exp: Math.max(0, num(playerRaw.exp, 0)),
      expNext: Math.max(1, num(playerRaw.expNext, 60)),
      maxHp,
      maxMp,
      hp: Math.min(maxHp, Math.max(0, num(playerRaw.hp, maxHp))),
      mp: Math.min(maxMp, Math.max(0, num(playerRaw.mp, maxMp))),
      atk: num(playerRaw.atk, cls.base.atk),
      def: num(playerRaw.def, cls.base.def),
      crit: num(playerRaw.crit, cls.base.crit),
      gold: Math.max(0, num(playerRaw.gold, 40)),
      weaponLevel: Math.max(0, num(playerRaw.weaponLevel, 0)),
      gauge: Math.min(100, Math.max(0, num(playerRaw.gauge, 0))),
      combo: 0,
      bestCombo: Math.max(0, num(playerRaw.bestCombo, 0)),
    };

    const masteryRaw = (obj.mastery ?? {}) as Record<string, unknown>;
    const mastery: Record<string, number> = {};
    for (const [key, value] of Object.entries(masteryRaw)) {
      if (typeof value === 'number' && Number.isFinite(value)) {
        mastery[key] = Math.min(100, Math.max(0, value));
      }
    }

    const reviewRaw = Array.isArray(obj.review) ? obj.review : [];
    const review = reviewRaw
      .filter((entry): entry is Record<string, unknown> => !!entry && typeof entry === 'object')
      .map((entry) => ({
        kanji: typeof entry.kanji === 'string' ? entry.kanji : '',
        word: typeof entry.word === 'string' ? entry.word : '',
        addedAt: num(entry.addedAt, Date.now()),
      }))
      .filter((entry) => entry.kanji.length > 0);

    const defeated = Array.isArray(obj.defeatedSlimes)
      ? obj.defeatedSlimes.filter((id): id is string => typeof id === 'string')
      : [];

    const statsRaw = (obj.stats ?? {}) as Record<string, unknown>;

    return {
      version: SAVE_VERSION,
      player,
      mastery,
      review,
      defeatedSlimes: defeated,
      stats: {
        correct: Math.max(0, num(statsRaw.correct, 0)),
        wrong: Math.max(0, num(statsRaw.wrong, 0)),
        battles: Math.max(0, num(statsRaw.battles, 0)),
        victories: Math.max(0, num(statsRaw.victories, 0)),
      },
      createdAt: num(obj.createdAt, Date.now()),
      updatedAt: num(obj.updatedAt, Date.now()),
    };
  }
}
