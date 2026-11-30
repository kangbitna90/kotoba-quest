import Phaser from 'phaser';
import { type ClassDef, type PlayerState } from '../systems/CharacterSystem';
import { FONT_FAMILY, PALETTE, drawPanel, tx } from './theme';

export class BarMeter {
  private g: Phaser.GameObjects.Graphics;
  private label: Phaser.GameObjects.Text;
  private readonly x: number;
  private readonly y: number;
  private readonly w: number;
  private readonly h: number;
  private color: number;
  private ratio = 1;
  private text = '';

  constructor(
    scene: Phaser.Scene,
    parent: Phaser.GameObjects.Container,
    x: number,
    y: number,
    w: number,
    h: number,
    color: number,
    fontSize = 10,
    showText = true,
  ) {
    this.x = x;
    this.y = y;
    this.w = w;
    this.h = h;
    this.color = color;
    this.g = scene.add.graphics();
    this.label = scene.add
      .text(x + 7, y + h / 2, '', {
        fontFamily: FONT_FAMILY,
        fontSize: `${fontSize}px`,
        color: '#ffffff',
        fontStyle: 'bold',
      })
      .setOrigin(0, 0.5)
      .setVisible(showText);
    parent.add([this.g, this.label]);
    this.set(1, '');
  }

  setColor(color: number): void {
    this.color = color;
    this.redraw();
  }

  set(ratio: number, text: string): void {
    this.ratio = Math.min(1, Math.max(0, ratio));
    this.text = text;
    this.redraw();
  }

  private redraw(): void {
    const { x, y, w, h, g } = this;
    g.clear();
    g.fillStyle(0x05070f, 0.75);
    g.fillRoundedRect(x, y, w, h, h / 2);
    const fillW = Math.max(this.ratio > 0 ? h : 0, w * this.ratio);
    if (this.ratio > 0) {
      g.fillStyle(this.color, 1);
      g.fillRoundedRect(x, y, fillW, h, h / 2);
      g.fillStyle(0xffffff, 0.18);
      g.fillRoundedRect(x + 2, y + 2, Math.max(0, fillW - 4), h * 0.35, h * 0.2);
    }
    g.lineStyle(1, 0xffffff, 0.18);
    g.strokeRoundedRect(x, y, w, h, h / 2);
    this.label.setText(this.text);
  }
}

/**
 * Persistent in-game HUD: character card (class / level / HP / MP), gold and
 * the stage name. Anchored to the camera and re-laid out on resize.
 */
export class Hud {
  readonly root: Phaser.GameObjects.Container;
  private readonly scene: Phaser.Scene;
  private readonly panelW = 250;
  private readonly panelH = 92;
  private frame: Phaser.GameObjects.Graphics;
  private emblem: Phaser.GameObjects.Arc;
  private emblemText: Phaser.GameObjects.Text;
  private nameText: Phaser.GameObjects.Text;
  private levelText: Phaser.GameObjects.Text;
  private hpBar: BarMeter;
  private mpBar: BarMeter;
  private goldRoot: Phaser.GameObjects.Container;
  private goldText: Phaser.GameObjects.Text;
  private reviewRoot: Phaser.GameObjects.Container;
  private reviewText: Phaser.GameObjects.Text;
  private stageText: Phaser.GameObjects.Text;
  private weaponText: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene, stage: string, layer?: Phaser.GameObjects.Container) {
    this.scene = scene;
    this.root = scene.add.container(14, 14).setDepth(900);

    this.frame = scene.add.graphics();
    drawPanel(this.frame, this.panelW, this.panelH, {
      radius: 18,
      fill: PALETTE.panel,
      border: PALETTE.border,
      alpha: 0.92,
    });

    this.emblem = scene.add.circle(38, 46, 23, 0x8b6cff).setStrokeStyle(2, 0xffffff, 0.35);
    this.emblemText = scene.add.text(38, 46, '⚔️', tx(20)).setOrigin(0.5);
    this.nameText = scene.add.text(70, 13, '검사', tx(15, PALETTE.text, true));
    this.levelText = scene.add.text(this.panelW - 14, 15, 'Lv.1', tx(12, PALETTE.goldText, true)).setOrigin(1, 0);
    this.weaponText = scene.add.text(this.panelW - 14, 31, '', tx(10, PALETTE.textFaint)).setOrigin(1, 0);

    this.root.add([
      this.frame,
      this.emblem,
      this.emblemText,
      this.nameText,
      this.levelText,
      this.weaponText,
    ]);

    this.hpBar = new BarMeter(scene, this.root, 70, 46, this.panelW - 84, 13, PALETTE.green, 10);
    this.mpBar = new BarMeter(scene, this.root, 70, 64, this.panelW - 84, 13, PALETTE.blue, 10);

    // Gold chip (top-right).
    const goldBg = scene.add.graphics();
    goldBg.fillStyle(0x2a2208, 0.9);
    goldBg.fillRoundedRect(0, 0, 104, 34, 17);
    goldBg.lineStyle(1.5, PALETTE.goldDeep, 0.85);
    goldBg.strokeRoundedRect(0, 0, 104, 34, 17);
    const coin = scene.add.circle(18, 17, 9, PALETTE.gold).setStrokeStyle(2, 0xc98f00, 0.9);
    const won = scene.add.text(18, 17, 'G', tx(9, '#6b4b00', true)).setOrigin(0.5);
    this.goldText = scene.add.text(98, 17, '0', tx(14, PALETTE.goldText, true)).setOrigin(1, 0.5);
    this.goldRoot = scene.add.container(0, 0, [goldBg, coin, won, this.goldText]).setDepth(900);

    // Review chip (top-right, under gold).
    const revBg = scene.add.graphics();
    revBg.fillStyle(0x1a2145, 0.9);
    revBg.fillRoundedRect(0, 0, 104, 26, 13);
    revBg.lineStyle(1, PALETTE.border, 0.8);
    revBg.strokeRoundedRect(0, 0, 104, 26, 13);
    this.reviewText = scene.add.text(52, 13, '복습 0', tx(11, '#ffb4b4')).setOrigin(0.5);
    this.reviewRoot = scene.add
      .container(0, 0, [revBg, this.reviewText])
      .setDepth(900)
      .setAlpha(0.0);

    this.stageText = scene.add.text(0, 0, stage, tx(12, '#c9d6ff')).setOrigin(0.5, 0).setDepth(900);

    // Lives in the scene's camera-anchored UI layer when one is given, so the
    // whole HUD is positioned, drawn and hit-tested in one coordinate space.
    if (layer) {
      layer.add([this.root, this.goldRoot, this.reviewRoot, this.stageText]);
    }
  }

  layout(width: number, height: number): void {
    this.root.setPosition(14, 14);
    this.goldRoot.setPosition(width - 118, 14);
    this.reviewRoot.setPosition(width - 118, 54);
    this.stageText.setPosition(width / 2, 16).setVisible(width >= 780);
    void height;
  }

  update(player: PlayerState, def: ClassDef, reviewCount: number): void {
    this.emblem.fillColor = def.color;
    this.emblemText.setText(def.emoji);
    this.nameText.setText(def.name);
    this.levelText.setText(`Lv.${player.level}`);
    this.weaponText.setText(player.weaponLevel > 0 ? `무기 +${player.weaponLevel}` : '');
    this.hpBar.set(
      player.maxHp > 0 ? player.hp / player.maxHp : 0,
      `HP ${Math.round(player.hp)}/${player.maxHp}`,
    );
    this.hpBar.setColor(player.hp / player.maxHp < 0.3 ? PALETTE.red : PALETTE.green);
    this.mpBar.set(
      player.maxMp > 0 ? player.mp / player.maxMp : 0,
      `MP ${Math.round(player.mp)}/${player.maxMp}`,
    );
    this.goldText.setText(`${player.gold}`);
    this.reviewText.setText(`복습 ${reviewCount}`);
    this.reviewRoot.setAlpha(reviewCount > 0 ? 1 : 0);
  }

  setStage(label: string): void {
    this.stageText.setText(label);
  }

  pingGold(): void {
    this.scene.tweens.add({
      targets: this.goldRoot,
      scale: { from: 1, to: 1.12 },
      duration: 150,
      yoyo: true,
    });
  }

}
