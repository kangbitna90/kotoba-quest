import Phaser from 'phaser';
import { FONT_FAMILY, PALETTE, css, darken, lighten } from './theme';

export type ButtonVariant = 'solid' | 'ghost' | 'gold' | 'danger' | 'success';

export interface UiButtonConfig {
  width: number;
  height: number;
  label: string;
  fontSize?: number;
  variant?: ButtonVariant;
  accent?: number;
  radius?: number;
  textColor?: string;
  onClick?: () => void;
  enabled?: boolean;
  bold?: boolean;
  padding?: number;
}

/**
 * A rounded, hover/press-aware button built from graphics + text so the game
 * needs no external UI atlas. Origin is the button centre.
 */
export class UiButton extends Phaser.GameObjects.Container {
  readonly cfg: UiButtonConfig;
  private bg: Phaser.GameObjects.Graphics;
  private labelText: Phaser.GameObjects.Text;
  private hovered = false;
  private pressed = false;
  private _enabled: boolean;
  private _selected = false;
  private baseFill: number;
  private baseTextColor: string;

  constructor(scene: Phaser.Scene, x: number, y: number, cfg: UiButtonConfig) {
    super(scene, x, y);
    this.cfg = cfg;
    this._enabled = cfg.enabled !== false;

    let fill = cfg.accent ?? PALETTE.panelSoft;
    if (cfg.variant === 'gold') fill = cfg.accent ?? PALETTE.goldDeep;
    if (cfg.variant === 'danger') fill = cfg.accent ?? 0x8f2b2b;
    if (cfg.variant === 'success') fill = cfg.accent ?? PALETTE.greenDeep;
    this.baseFill = fill;

    let textColor = cfg.textColor ?? PALETTE.text;
    if (cfg.variant === 'gold') textColor = '#231a05';
    if (cfg.variant === 'success') textColor = '#04140a';
    this.baseTextColor = textColor;

    this.bg = scene.add.graphics();
    this.labelText = scene.add
      .text(0, 0, cfg.label, {
        fontFamily: FONT_FAMILY,
        fontSize: `${cfg.fontSize ?? 16}px`,
        color: textColor,
        fontStyle: cfg.bold === false ? 'normal' : 'bold',
        align: 'center',
        wordWrap: { width: Math.max(24, cfg.width - (cfg.padding ?? 16) * 2), useAdvancedWrap: true },
      })
      .setOrigin(0.5);

    this.add([this.bg, this.labelText]);
    this.redraw();
    this.setSize(cfg.width, cfg.height);
    this.setInteractive(
      new Phaser.Geom.Rectangle(-cfg.width / 2, -cfg.height / 2, cfg.width, cfg.height),
      Phaser.Geom.Rectangle.Contains,
    );
    if (this._enabled) this.input!.cursor = 'pointer';

    this.on('pointerover', () => {
      if (!this._enabled) return;
      this.hovered = true;
      this.redraw();
    });
    this.on('pointerout', () => {
      this.hovered = false;
      this.pressed = false;
      this.redraw();
    });
    this.on('pointerdown', () => {
      if (!this._enabled) return;
      this.pressed = true;
      this.redraw();
    });
    this.on('pointerup', () => {
      if (!this._enabled) return;
      const wasPressed = this.pressed;
      this.pressed = false;
      this.redraw();
      if (wasPressed) cfg.onClick?.();
    });

    scene.add.existing(this);
  }

  private redraw(): void {
    const w = this.cfg.width;
    const h = this.cfg.height;
    const radius = this.cfg.radius ?? Math.min(16, h / 2);
    const g = this.bg;
    g.clear();

    let fill = this.baseFill;
    if (this.cfg.variant === 'ghost') {
      fill = this.selected ? lighten(this.baseFill, 0.22) : darken(this.baseFill, 0.25);
    }
    if (this.hovered && this._enabled) fill = lighten(fill, 0.14);
    if (this.pressed && this._enabled) fill = darken(fill, 0.12);
    if (!this._enabled) fill = darken(fill, 0.35);

    g.fillStyle(0x000000, 0.3);
    g.fillRoundedRect(-w / 2 + 2, -h / 2 + 4, w, h, radius);
    g.fillStyle(fill, this.cfg.variant === 'ghost' ? 0.55 : 1);
    g.fillRoundedRect(-w / 2, -h / 2, w, h, radius);

    if (this.cfg.variant === 'ghost') {
      g.lineStyle(this.selected ? 2.5 : 1.5, this.selected ? PALETTE.gold : PALETTE.border, this._enabled ? 0.95 : 0.4);
    } else {
      g.lineStyle(1.5, lighten(fill, 0.45), this._enabled ? 0.85 : 0.3);
    }
    g.strokeRoundedRect(-w / 2, -h / 2, w, h, radius);

    if (this.selected) {
      g.lineStyle(2.5, PALETTE.gold, 1);
      g.strokeRoundedRect(-w / 2 - 3, -h / 2 - 3, w + 6, h + 6, radius + 3);
    }

    if (!this._enabled) {
      // Dim unavailable actions so a gold "ultimate" never looks usable.
      g.fillStyle(0x05070f, 0.55);
      g.fillRoundedRect(-w / 2, -h / 2, w, h, radius);
    }

    this.labelText
      .setColor(this._enabled ? this.baseTextColor : '#77809c')
      .setAlpha(this._enabled ? 1 : 0.75)
      .setY(this.pressed && this._enabled ? 1.5 : 0);
  }

  setLabel(label: string): this {
    this.labelText.setText(label);
    return this;
  }

  setTextColor(color: string): this {
    this.baseTextColor = color;
    this.labelText.setColor(color);
    return this;
  }

  setEnabled(enabled: boolean): this {
    if (this._enabled === enabled) return this;
    this._enabled = enabled;
    this.hovered = false;
    this.pressed = false;
    if (this.input) this.input.cursor = enabled ? 'pointer' : 'default';
    this.redraw();
    return this;
  }

  get enabled(): boolean {
    return this._enabled;
  }

  setSelected(selected: boolean): this {
    this._selected = selected;
    this.redraw();
    return this;
  }

  get selected(): boolean {
    return this._selected;
  }

  setVisible2(v: boolean): this {
    this.setVisible(v);
    if (!v) {
      this.hovered = false;
      this.pressed = false;
    }
    return this;
  }

  setOpacity(alpha: number): this {
    this.setAlpha(alpha);
    return this;
  }

  pulse(): void {
    // Animate the label only: transforming the container mid-press would make
    // Phaser's input manager treat the pointer as having left the button.
    this.scene.tweens.add({
      targets: this.labelText,
      y: { from: 0, to: -3 },
      duration: 180,
      yoyo: true,
      ease: 'Sine.easeInOut',
    });
  }

  /** Programmatic click (keyboard shortcuts). */
  trigger(): void {
    if (!this._enabled) return;
    this.cfg.onClick?.();
  }

  override destroy(fromScene?: boolean): void {
    super.destroy(fromScene);
  }
}

/** Small helper to build a chip (rounded label) used for badges. */
export function makeChip(
  scene: Phaser.Scene,
  x: number,
  y: number,
  label: string,
  fill: number,
  textColor = css(0xffffff),
  fontSize = 12,
): Phaser.GameObjects.Container {
  const text = scene.add.text(0, 0, label, {
    fontFamily: FONT_FAMILY,
    fontSize: `${fontSize}px`,
    color: textColor,
    fontStyle: 'bold',
  });
  text.setOrigin(0.5);
  const w = text.width + 20;
  const h = 24;
  const g = scene.add.graphics();
  g.fillStyle(fill, 0.9);
  g.fillRoundedRect(-w / 2, -h / 2, w, h, 12);
  g.lineStyle(1, lighten(fill, 0.4), 0.6);
  g.strokeRoundedRect(-w / 2, -h / 2, w, h, 12);
  const c = scene.add.container(x, y, [g, text]);
  return c;
}
