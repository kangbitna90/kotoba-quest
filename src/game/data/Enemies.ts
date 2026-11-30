export interface SlimeType {
  key: string;
  name: string;
  color: number;
  accent: number;
  level: number;
  hp: number;
  atk: number;
  exp: number;
  gold: number;
  blurb: string;
}

export const SLIME_TYPES: SlimeType[] = [
  {
    key: 'forest',
    name: '풀슬라임',
    color: 0x5ed37a,
    accent: 0x2fa35a,
    level: 1,
    hp: 70,
    atk: 9,
    exp: 40,
    gold: 18,
    blurb: '한자를 아주 조금 아는 풀잎 슬라임.',
  },
  {
    key: 'water',
    name: '물슬라임',
    color: 0x4fc3f7,
    accent: 0x1f7fa8,
    level: 2,
    hp: 95,
    atk: 12,
    exp: 60,
    gold: 26,
    blurb: '물의 한자를 외우고 있는 촉촉한 슬라임.',
  },
  {
    key: 'fire',
    name: '불꽃슬라임',
    color: 0xff8a5c,
    accent: 0xc0392b,
    level: 3,
    hp: 125,
    atk: 15,
    exp: 90,
    gold: 38,
    blurb: '火의 기운이 서린 뜨거운 슬라임.',
  },
  {
    key: 'night',
    name: '밤슬라임',
    color: 0x9b7bff,
    accent: 0x5b3bbf,
    level: 3,
    hp: 140,
    atk: 17,
    exp: 110,
    gold: 46,
    blurb: '어둠 속에서 月의 한자를 중얼거린다.',
  },
];

export interface SlimeSpawn {
  id: string;
  typeKey: string;
  x: number;
  minX: number;
  maxX: number;
  speed: number;
}

/** Fixed spawn table for the Stage-2 hunting field (마을 밖 사냥터). */
export const FIELD_SPAWNS: SlimeSpawn[] = [
  { id: 'slime-1', typeKey: 'forest', x: 1050, minX: 900, maxX: 1250, speed: 55 },
  { id: 'slime-2', typeKey: 'water', x: 1480, minX: 1330, maxX: 1680, speed: 70 },
  { id: 'slime-3', typeKey: 'fire', x: 1950, minX: 1800, maxX: 2180, speed: 85 },
  { id: 'slime-4', typeKey: 'night', x: 2400, minX: 2260, maxX: 2620, speed: 95 },
];

export function getSlimeType(key: string): SlimeType {
  return SLIME_TYPES.find((s) => s.key === key) ?? SLIME_TYPES[0];
}
