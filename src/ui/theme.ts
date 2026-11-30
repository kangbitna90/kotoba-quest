import Phaser from 'phaser';

export const FONT_FAMILY =
  "'Noto Sans CJK KR', 'Noto Sans KR', 'Apple SD Gothic Neo', 'Malgun Gothic', system-ui, sans-serif";

export const PALETTE = {
  navy: 0x0b1026,
  deep: 0x070a18,
  panel: 0x141c3a,
  panelSoft: 0x1b2550,
  panelLight: 0x243066,
  border: 0x3d4f92,
  borderSoft: 0x2b3768,
  gold: 0xffd166,
  goldDeep: 0xffb020,
  green: 0x4ade80,
  greenDeep: 0x1f9d55,
  red: 0xf87171,
  redDeep: 0xb91c1c,
  blue: 0x60a5fa,
  purple: 0xa78bfa,
  text: '#eaf0ff',
  textDim: '#9fb0e0',
  textFaint: '#6b7ba8',
  white: '#ffffff',
  goldText: '#ffd166',
};

export type TextStyle = Phaser.Types.GameObjects.Text.TextStyle;

export function tx(size: number, color: string = PALETTE.text, bold = false): TextStyle {
  return {
    fontFamily: FONT_FAMILY,
    fontSize: `${size}px`,
    color,
    fontStyle: bold ? 'bold' : 'normal',
  };
}

/** Blend a colour toward white (amount 0..1) — used for hover states. */
export function lighten(color: number, amount: number): number {
  const c = Phaser.Display.Color.ValueToColor(color);
  const w = Phaser.Display.Color.ValueToColor(0xffffff);
  const i = Phaser.Display.Color.Interpolate.ColorWithColor(c, w, 100, Math.round(amount * 100));
  return Phaser.Display.Color.GetColor(i.r, i.g, i.b);
}

/** Blend a colour toward black. */
export function darken(color: number, amount: number): number {
  const c = Phaser.Display.Color.ValueToColor(color);
  const b = Phaser.Display.Color.ValueToColor(0x000000);
  const i = Phaser.Display.Color.Interpolate.ColorWithColor(c, b, 100, Math.round(amount * 100));
  return Phaser.Display.Color.GetColor(i.r, i.g, i.b);
}

export function css(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}

export interface PanelStyle {
  fill?: number;
  border?: number;
  alpha?: number;
  borderAlpha?: number;
  radius?: number;
}

/** Draws a rounded panel into a graphics object anchored at its top-left. */
export function drawPanel(
  g: Phaser.GameObjects.Graphics,
  w: number,
  h: number,
  style: PanelStyle = {},
): void {
  const radius = style.radius ?? 18;
  g.clear();
  g.fillStyle(0x000000, 0.35);
  g.fillRoundedRect(4, 6, w, h, radius);
  g.fillStyle(style.fill ?? PALETTE.panel, style.alpha ?? 0.96);
  g.fillRoundedRect(0, 0, w, h, radius);
  g.lineStyle(2, style.border ?? PALETTE.border, style.borderAlpha ?? 0.9);
  g.strokeRoundedRect(0, 0, w, h, radius);
  g.lineStyle(1, 0xffffff, 0.08);
  g.strokeRoundedRect(1.5, 1.5, w - 3, h - 3, radius - 1.5);
}

export function gradientRect(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  top: number,
  bottom: number,
): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();
  const steps = 24;
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const c = Phaser.Display.Color.Interpolate.ColorWithColor(
      Phaser.Display.Color.ValueToColor(top),
      Phaser.Display.Color.ValueToColor(bottom),
      steps - 1,
      i,
    );
    g.fillStyle(Phaser.Display.Color.GetColor(c.r, c.g, c.b), 1);
    g.fillRect(x, y + (h / steps) * i, w, h / steps + 1);
    void t;
  }
  return g;
}
