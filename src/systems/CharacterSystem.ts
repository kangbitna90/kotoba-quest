export type ClassId = 'warrior' | 'mage' | 'archer' | 'rogue' | 'priest' | 'summoner';

export type SkillKind = 'multi' | 'burst' | 'pierce' | 'crit' | 'heal' | 'summon';

export interface ClassSkillDef {
  name: string;
  emoji: string;
  mp: number;
  power: number;
  kind: SkillKind;
  desc: string;
}

export interface ClassDef {
  id: ClassId;
  name: string;
  emoji: string;
  color: number;
  cssColor: string;
  tagline: string;
  desc: string;
  base: { hp: number; mp: number; atk: number; def: number; crit: number };
  skill: ClassSkillDef;
}

export const CLASSES: ClassDef[] = [
  {
    id: 'warrior',
    name: '검사',
    emoji: '⚔️',
    color: 0xe05a4f,
    cssColor: '#e05a4f',
    tagline: '정면 돌파의 화신',
    desc: '높은 체력과 공격력. 칼날 폭풍으로 두 번 연속 베어냅니다.',
    base: { hp: 145, mp: 30, atk: 18, def: 8, crit: 0.1 },
    skill: { name: '칼날 폭풍', emoji: '🌀', mp: 12, power: 2.0, kind: 'multi', desc: '2연속 베기' },
  },
  {
    id: 'mage',
    name: '마법사',
    emoji: '🔮',
    color: 0x8b6cff,
    cssColor: '#8b6cff',
    tagline: '한자 지식의 연금술사',
    desc: '가장 많은 마나. 화염구가 적의 방어를 태워버립니다.',
    base: { hp: 100, mp: 62, atk: 16, def: 4, crit: 0.12 },
    skill: { name: '화염구', emoji: '🔥', mp: 14, power: 2.4, kind: 'burst', desc: '방어력 무시 마법' },
  },
  {
    id: 'archer',
    name: '궁수',
    emoji: '🏹',
    color: 0x3ccf7e,
    cssColor: '#3ccf7e',
    tagline: '긴 사거리의 명중률',
    desc: '높은 치명타 확률. 관통 사격은 방어구를 꿰뚫습니다.',
    base: { hp: 115, mp: 40, atk: 17, def: 5, crit: 0.25 },
    skill: { name: '관통 사격', emoji: '🎯', mp: 12, power: 2.2, kind: 'pierce', desc: '치명타 확률 +40%' },
  },
  {
    id: 'rogue',
    name: '도적',
    emoji: '🗡️',
    color: 0xf2c94c,
    cssColor: '#f2c94c',
    tagline: '그림자 속의 일격',
    desc: '최고의 공격력. 급습은 콤보를 이어가며 급소를 노립니다.',
    base: { hp: 110, mp: 40, atk: 19, def: 5, crit: 0.3 },
    skill: { name: '그림자 급습', emoji: '💨', mp: 12, power: 2.1, kind: 'crit', desc: '급소 공격 · 콤보 유지' },
  },
  {
    id: 'priest',
    name: '성직자',
    emoji: '✨',
    color: 0x5aa9f7,
    cssColor: '#5aa9f7',
    tagline: '빛의 치유사',
    desc: '든든한 방어력. 치유의 빛으로 체력을 회복하며 싸웁니다.',
    base: { hp: 128, mp: 56, atk: 14, def: 7, crit: 0.08 },
    skill: { name: '치유의 빛', emoji: '🌟', mp: 16, power: 1.3, kind: 'heal', desc: 'HP 25% 회복 + 신성 피해' },
  },
  {
    id: 'summoner',
    name: '소환사',
    emoji: '🐉',
    color: 0x2ec4b6,
    cssColor: '#2ec4b6',
    tagline: '정령과 함께 걷는 자',
    desc: '빠른 필살기 게이지. 정령 소환은 추가 타격과 함께 게이지를 채웁니다.',
    base: { hp: 108, mp: 50, atk: 15, def: 6, crit: 0.15 },
    skill: { name: '정령 소환', emoji: '🌊', mp: 15, power: 2.6, kind: 'summon', desc: '정령 추가 타격 + 게이지' },
  },
];

export function getClass(id: ClassId): ClassDef {
  return CLASSES.find((c) => c.id === id) ?? CLASSES[0];
}

export interface PlayerState {
  classId: ClassId;
  level: number;
  exp: number;
  expNext: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  atk: number;
  def: number;
  crit: number;
  gold: number;
  weaponLevel: number;
  gauge: number;
  combo: number;
  bestCombo: number;
}

export interface ReviewEntry {
  kanji: string;
  word: string;
  addedAt: number;
}

export interface GameStats {
  correct: number;
  wrong: number;
  battles: number;
  victories: number;
}

export interface GameData {
  version: number;
  player: PlayerState;
  mastery: Record<string, number>;
  review: ReviewEntry[];
  defeatedSlimes: string[];
  stats: GameStats;
  createdAt: number;
  updatedAt: number;
}

export const SAVE_VERSION = 1;
export const EXP_BASE = 60;

export class CharacterSystem {
  data: GameData | null = null;

  get player(): PlayerState {
    if (!this.data) throw new Error('KOTOBA QUEST: 캐릭터가 아직 생성되지 않았습니다.');
    return this.data.player;
  }

  get klass(): ClassDef {
    return getClass(this.player.classId);
  }

  get stats(): GameStats {
    if (!this.data) throw new Error('KOTOBA QUEST: 캐릭터가 아직 생성되지 않았습니다.');
    return this.data.stats;
  }

  hasCharacter(): boolean {
    return this.data !== null;
  }

  newGame(classId: ClassId, gold = 40): GameData {
    const def = getClass(classId);
    const now = Date.now();
    this.data = {
      version: SAVE_VERSION,
      player: {
        classId,
        level: 1,
        exp: 0,
        expNext: EXP_BASE,
        hp: def.base.hp,
        maxHp: def.base.hp,
        mp: def.base.mp,
        maxMp: def.base.mp,
        atk: def.base.atk,
        def: def.base.def,
        crit: def.base.crit,
        gold,
        weaponLevel: 0,
        gauge: 0,
        combo: 0,
        bestCombo: 0,
      },
      mastery: {},
      review: [],
      defeatedSlimes: [],
      stats: { correct: 0, wrong: 0, battles: 0, victories: 0 },
      createdAt: now,
      updatedAt: now,
    };
    return this.data;
  }

  load(data: GameData): GameData {
    this.data = data;
    return data;
  }

  /** Adds mastery (0-100) for a kanji and returns the new value. */
  addMastery(kanji: string, amount: number): number {
    if (!this.data) return 0;
    const current = this.data.mastery[kanji] ?? 0;
    const next = Phaser_clamp(current + amount, 0, 100);
    this.data.mastery[kanji] = next;
    if (next >= 100) {
      this.data.mastery[kanji] = 100;
    }
    return next;
  }

  masteryOf(kanji: string): number {
    return this.data?.mastery[kanji] ?? 0;
  }

  /** Average mastery across the whole database list supplied. */
  averageMastery(chars: string[]): number {
    if (chars.length === 0) return 0;
    const total = chars.reduce((sum, c) => sum + this.masteryOf(c), 0);
    return Math.round(total / chars.length);
  }

  addReview(kanji: string, word: string): void {
    if (!this.data) return;
    const exists = this.data.review.some((r) => r.kanji === kanji && r.word === word);
    if (!exists) {
      this.data.review.unshift({ kanji, word, addedAt: Date.now() });
      this.data.review = this.data.review.slice(0, 20);
    }
  }

  removeReview(index: number): void {
    if (!this.data) return;
    this.data.review.splice(index, 1);
  }

  /** Drops every review entry for one kanji; returns how many were removed. */
  clearReview(kanji: string): number {
    if (!this.data) return 0;
    const before = this.data.review.length;
    this.data.review = this.data.review.filter((r) => r.kanji !== kanji);
    return before - this.data.review.length;
  }

  recordAnswer(correct: boolean): void {
    if (!this.data) return;
    if (correct) {
      this.data.stats.correct += 1;
    } else {
      this.data.stats.wrong += 1;
    }
  }

  gainExp(amount: number): { levelsGained: number; levels: number[] } {
    if (!this.data) return { levelsGained: 0, levels: [] };
    const p = this.data.player;
    p.exp += amount;
    const levels: number[] = [];
    while (p.exp >= p.expNext) {
      p.exp -= p.expNext;
      p.level += 1;
      p.expNext = Math.round(EXP_BASE + p.level * 45);
      p.maxHp += 12;
      p.maxMp += 5;
      p.atk += 2;
      p.def += 1;
      p.hp = p.maxHp;
      p.mp = p.maxMp;
      levels.push(p.level);
    }
    return { levelsGained: levels.length, levels };
  }

  gainGold(amount: number): void {
    if (!this.data) return;
    this.data.player.gold = Math.max(0, this.data.player.gold + amount);
  }

  spendGold(amount: number): boolean {
    if (!this.data) return false;
    if (this.data.player.gold < amount) return false;
    this.data.player.gold -= amount;
    return true;
  }

  damage(amount: number): number {
    const p = this.player;
    p.hp = Phaser_clamp(p.hp - amount, 0, p.maxHp);
    return p.hp;
  }

  healHp(amount: number): number {
    const p = this.player;
    p.hp = Phaser_clamp(p.hp + amount, 0, p.maxHp);
    return p.hp;
  }

  restoreMp(amount: number): void {
    const p = this.player;
    p.mp = Phaser_clamp(p.mp + amount, 0, p.maxMp);
  }

  useMp(amount: number): boolean {
    const p = this.player;
    if (p.mp < amount) return false;
    p.mp -= amount;
    return true;
  }

  addGauge(amount: number): number {
    const p = this.player;
    p.gauge = Phaser_clamp(p.gauge + amount, 0, 100);
    return p.gauge;
  }

  spendGauge(): boolean {
    const p = this.player;
    if (p.gauge < 100) return false;
    p.gauge = 0;
    return true;
  }

  bumpCombo(correct: boolean): number {
    const p = this.player;
    p.combo = correct ? p.combo + 1 : 0;
    p.bestCombo = Math.max(p.bestCombo, p.combo);
    return p.combo;
  }

  isDefeated(slimeId: string): boolean {
    return this.data?.defeatedSlimes.includes(slimeId) ?? false;
  }

  markDefeated(slimeId: string): void {
    if (!this.data) return;
    if (!this.data.defeatedSlimes.includes(slimeId)) {
      this.data.defeatedSlimes.push(slimeId);
    }
    this.data.stats.victories += 1;
  }

  addBattle(): void {
    if (!this.data) return;
    this.data.stats.battles += 1;
  }
}

function Phaser_clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export const characterSystem = new CharacterSystem();
