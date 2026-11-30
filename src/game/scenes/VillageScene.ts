import Phaser from 'phaser';
import { characterSystem } from '../../systems/CharacterSystem';
import { SaveSystem } from '../../systems/SaveSystem';
import { KanjiDatabase } from '../../learning/KanjiDatabase';
import { Hud } from '../../ui/Hud';
import { UiButton } from '../../ui/UiButton';
import { PALETTE, darken, drawPanel, tx } from '../../ui/theme';
import { cameraOffset, textureScale, view } from '../../render/retina';

type InteractableId = 'teacher' | 'merchant' | 'portal';

interface Interactable {
  id: InteractableId;
  x: number;
  y: number;
  range: number;
  label: string;
}

const WORLD_W = 2800;

export class VillageScene extends Phaser.Scene {
  private player!: Phaser.Physics.Arcade.Sprite;
  private solids: Phaser.GameObjects.GameObject[] = [];
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private hud!: Hud;
  private groundY = 600;
  private worldH = 800;
  private interactables: Interactable[] = [];
  private nearest: Interactable | null = null;
  private contextBtn?: UiButton;
  private marker?: Phaser.GameObjects.Text;
  private modal: Phaser.GameObjects.Container | null = null;
  private touch = false;
  private moveLeft = false;
  private moveRight = false;
  private jumpQueued = false;
  private transitioning = false;
  private resizeTimer?: Phaser.Time.TimerEvent;
  private shadow?: Phaser.GameObjects.Image;
  private uiRoot!: Phaser.GameObjects.Container;
  private bgRoot!: Phaser.GameObjects.Container;
  private db = KanjiDatabase.instance;

  constructor() {
    super('VillageScene');
  }

  create(): void {
    this.interactables = [];
    this.nearest = null;
    this.modal = null;
    this.moveLeft = false;
    this.moveRight = false;
    this.jumpQueued = false;
    this.transitioning = false;

    const { width, height } = view;
    this.groundY = Math.max(560, height - 150);
    this.worldH = Math.max(height, this.groundY + 150);
    this.touch = this.sys.game.device.input.touch;
    this.physics.resume();
    this.keys = this.input.keyboard!.addKeys('LEFT,RIGHT,A,D,SPACE,UP,W,E,ESC') as Record<
      string,
      Phaser.Input.Keyboard.Key
    >;
    this.input.keyboard!.on('keydown-ESC', () => this.closeModal());
    this.input.keyboard!.on('keydown-E', () => this.interact());
    this.input.keyboard!.on('keydown-SPACE', () => (this.jumpQueued = true));

    this.physics.world.setBounds(0, 0, WORLD_W, this.worldH);
    this.cameras.main.setBounds(0, 0, WORLD_W, this.worldH);
    this.cameras.main.setBackgroundColor('#8fd3ff');
    // One CSS unit is drawn with DPR device pixels; the camera zoom does that.
    this.cameras.main.setZoom(view.dpr);
    // Camera-anchored UI lives in one container pinned to the camera each frame
    // (see followPlayer). It is world space, so taps hit it where it is drawn.
    this.uiRoot = this.add.container(0, 0).setDepth(900);
    // Camera-anchored backdrop (sky, moon, fog) stays behind the world.
    this.bgRoot = this.add.container(0, 0).setDepth(-100);

    this.buildBackground(width);
    this.buildTerrain();
    this.buildVillage();
    this.buildPlayer();
    this.buildInteractables();
    this.buildHud(width, height);
    this.buildControls(width, height);

    this.snapCameraToPlayer();
    this.cameras.main.fadeIn(420, 6, 10, 24);

    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
      this.tweens.killAll();
    });

    this.time.delayedCall(600, () => {
      this.showToast('교관에게 말을 걸어 한자를 익히고, 오른쪽 필드로 나가 보세요!', '#ffe9a8');
    });
  }

  // ------------------------------------------------------------- background
  private buildBackground(width: number): void {
    const h = view.height;
    const off = cameraOffset(this.cameras.main);
    const sky = this.add.graphics().setDepth(-100);
    this.bgRoot.add(sky);
    const steps = 26;
    for (let i = 0; i < steps; i++) {
      const c = Phaser.Display.Color.Interpolate.ColorWithColor(
        Phaser.Display.Color.ValueToColor(0x6fb7f0),
        Phaser.Display.Color.ValueToColor(0xffe6b8),
        steps - 1,
        i,
      );
      sky.fillStyle(Phaser.Display.Color.GetColor(c.r, c.g, c.b), 1);
      sky.fillRect(0, (h / steps) * i, width, h / steps + 1);
    }

    this.bgRoot.add(this.add.circle(width * 0.82, h * 0.16, 54, 0xfff6cf, 0.85).setDepth(-99));
    this.bgRoot.add(this.add.circle(width * 0.82, h * 0.16, 92, 0xfff0b8, 0.16).setDepth(-99));

    // Far mountains
    const far = this.add.graphics().setScrollFactor(0.12).setPosition(off.x, off.y).setDepth(-90);
    far.fillStyle(0x7fa8cf, 0.55);
    const baseY = this.groundY - 30;
    for (let i = 0; i < 8; i++) {
      const cx = i * 260 + 80;
      far.fillTriangle(cx - 200, baseY, cx, baseY - 230 - (i % 3) * 40, cx + 200, baseY);
    }
    far.fillStyle(0x9dc0de, 0.5);
    for (let i = 0; i < 7; i++) {
      const cx = i * 300 + 210;
      far.fillTriangle(cx - 170, baseY, cx, baseY - 150 - (i % 2) * 50, cx + 170, baseY);
    }

    // Clouds
    for (let i = 0; i < 6; i++) {
      const cloud = this.add.container(
        Phaser.Math.Between(0, width + 300) + off.x,
        Phaser.Math.Between(50, Math.round(h * 0.32)) + off.y,
      );
      const g = this.add.graphics();
      g.fillStyle(0xffffff, 0.55);
      g.fillEllipse(0, 0, 150, 42);
      g.fillEllipse(-50, 8, 90, 34);
      g.fillEllipse(52, 10, 100, 32);
      cloud.add(g);
      cloud.setScrollFactor(0.32).setDepth(-85);
      this.tweens.add({
        targets: cloud,
        x: cloud.x + Phaser.Math.Between(40, 120),
        duration: Phaser.Math.Between(16000, 26000),
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    }

    // Mid trees (parallax)
    const mid = this.add.graphics().setScrollFactor(0.55).setPosition(off.x, off.y).setDepth(-60);
    for (let i = 0; i < 22; i++) {
      const x = i * 90 + 20;
      const s = 0.55 + ((i * 37) % 10) / 24;
      mid.fillStyle(0x2f6b46, 0.55);
      mid.fillRect(x - 4 * s, this.groundY - 120 * s, 8 * s, 120 * s);
      mid.fillEllipse(x, this.groundY - 130 * s, 90 * s, 78 * s);
      mid.fillEllipse(x - 26 * s, this.groundY - 108 * s, 62 * s, 54 * s);
      mid.fillEllipse(x + 28 * s, this.groundY - 106 * s, 66 * s, 56 * s);
    }
  }

  private buildTerrain(): void {
    const groundH = this.worldH - this.groundY;
    this.add
      .tileSprite(0, this.groundY, WORLD_W, groundH, 'ground-strip')
      .setOrigin(0)
      .setTileScale(textureScale(), textureScale())
      .setDepth(0);
    // Soft grass lip
    const lip = this.add.graphics().setDepth(1);
    lip.fillStyle(0x9be6a6, 0.65);
    lip.fillRect(0, this.groundY, WORLD_W, 3);

    const groundZone = this.add.zone(WORLD_W / 2, this.groundY + groundH / 2, WORLD_W, groundH);
    this.physics.add.existing(groundZone, true);
    this.solids.push(groundZone);

    this.addPlatform(380, this.groundY - 108, 180);
    this.addPlatform(1010, this.groundY - 158, 168);
    this.addPlatform(1660, this.groundY - 118, 200);
    this.addPlatform(2140, this.groundY - 150, 168);
  }

  private addPlatform(x: number, top: number, w: number): void {
    const g = this.add.graphics().setDepth(6);
    g.fillStyle(0x6b4a30, 1);
    g.fillRoundedRect(x - w / 2, top, w, 18, 6);
    g.fillStyle(0x8a6242, 1);
    g.fillRoundedRect(x - w / 2, top, w, 8, 5);
    // supports
    g.fillStyle(0x4a3220, 1);
    g.fillRect(x - w / 2 + 12, top + 18, 8, 26);
    g.fillRect(x + w / 2 - 20, top + 18, 8, 26);

    const zone = this.add.zone(x, top + 9, w, 18);
    this.physics.add.existing(zone, true);
    const body = zone.body as Phaser.Physics.Arcade.StaticBody;
    body.checkCollision.down = false;
    body.checkCollision.left = false;
    body.checkCollision.right = false;
    this.solids.push(zone);
  }

  private buildVillage(): void {
    this.drawHouse(560, this.groundY, 330, 200, 0x9e3b3b, 0xf3e6cf, '한자 학당', 0x8f2f2f);
    this.drawStall(1180, this.groundY, 240, '잡화점');

    // Torii gate near the field exit
    const gate = this.add.graphics().setDepth(8);
    const gx = 2360;
    const gy = this.groundY;
    gate.fillStyle(0xc0392b, 1);
    gate.fillRect(gx - 90, gy - 170, 16, 170);
    gate.fillRect(gx + 74, gy - 170, 16, 170);
    gate.fillRect(gx - 116, gy - 186, 232, 16);
    gate.fillRect(gx - 104, gy - 160, 208, 12);
    gate.fillStyle(0x8f2318, 1);
    gate.fillRect(gx - 116, gy - 178, 232, 4);

    // Lanterns along the road
    [340, 1000, 1600, 2100].forEach((x, i) => this.drawLantern(x, this.groundY, i));

    // Bushes & rocks
    for (let i = 0; i < 12; i++) {
      const x = 260 + i * 210 + ((i * 53) % 60);
      if (x > 2300) break;
      const bush = this.add.graphics().setDepth(4);
      bush.fillStyle(0x3f8f5a, 0.95);
      bush.fillEllipse(x, this.groundY - 12, 70, 34);
      bush.fillEllipse(x - 24, this.groundY - 18, 40, 30);
      bush.fillStyle(0x54a86e, 0.9);
      bush.fillEllipse(x + 6, this.groundY - 22, 38, 26);
    }

    // Signpost near exit
    const sign = this.add.graphics().setDepth(9);
    sign.fillStyle(0x6b4a30, 1);
    sign.fillRect(2240, this.groundY - 96, 10, 96);
    sign.fillStyle(0x8a6242, 1);
    sign.fillRoundedRect(2180, this.groundY - 116, 140, 44, 8);
    this.add
      .text(2250, this.groundY - 94, '사냥터 →', tx(13, '#2a1b10', true))
      .setOrigin(0.5)
      .setDepth(10);
  }

  private drawHouse(x: number, groundY: number, w: number, h: number, roof: number, wall: number, label: string, roofDark: number): void {
    const g = this.add.graphics().setDepth(5);
    // walls
    g.fillStyle(wall, 1);
    g.fillRect(x, groundY - h, w, h);
    g.fillStyle(darken(wall, 0.12), 1);
    g.fillRect(x, groundY - h, w, 10);
    // roof
    g.fillStyle(roof, 1);
    g.beginPath();
    g.moveTo(x - 26, groundY - h);
    g.lineTo(x + w / 2, groundY - h - 66);
    g.lineTo(x + w + 26, groundY - h);
    g.closePath();
    g.fillPath();
    g.fillStyle(roofDark, 1);
    g.fillRect(x - 26, groundY - h - 6, w + 52, 12);
    // door
    g.fillStyle(0x3a2617, 1);
    g.fillRoundedRect(x + w / 2 - 30, groundY - 92, 60, 92, { tl: 28, tr: 28, bl: 0, br: 0 });
    g.fillStyle(0xffe08a, 0.25);
    g.fillRoundedRect(x + w / 2 - 24, groundY - 84, 48, 60, { tl: 22, tr: 22, bl: 0, br: 0 });
    // windows
    g.fillStyle(0xffe08a, 0.9);
    g.fillRoundedRect(x + 22, groundY - h + 54, 42, 36, 6);
    g.fillRoundedRect(x + w - 64, groundY - h + 54, 42, 36, 6);
    g.lineStyle(3, 0x6b4a30, 1);
    g.strokeRoundedRect(x + 22, groundY - h + 54, 42, 36, 6);
    g.strokeRoundedRect(x + w - 64, groundY - h + 54, 42, 36, 6);
    // sign board
    g.fillStyle(0x2a1b10, 1);
    g.fillRoundedRect(x + w / 2 - 70, groundY - h - 12, 140, 38, 8);
    g.lineStyle(2, PALETTE.gold, 0.8);
    g.strokeRoundedRect(x + w / 2 - 70, groundY - h - 12, 140, 38, 8);
    this.add
      .text(x + w / 2, groundY - h + 7, label, tx(17, '#ffe9a8', true))
      .setOrigin(0.5)
      .setDepth(6);
  }

  private drawStall(x: number, groundY: number, w: number, label: string): void {
    const g = this.add.graphics().setDepth(5);
    const h = 150;
    // posts
    g.fillStyle(0x6b4a30, 1);
    g.fillRect(x - w / 2 + 8, groundY - h, 10, h);
    g.fillRect(x + w / 2 - 18, groundY - h, 10, h);
    // counter
    g.fillStyle(0x8a6242, 1);
    g.fillRoundedRect(x - w / 2, groundY - 62, w, 62, 6);
    g.fillStyle(0xa77a52, 1);
    g.fillRect(x - w / 2, groundY - 62, w, 10);
    // awning stripes
    for (let i = 0; i < 8; i++) {
      g.fillStyle(i % 2 === 0 ? 0xd94f4f : 0xf7ecd7, 1);
      g.fillRect(x - w / 2 + (i * w) / 8, groundY - h - 26, w / 8, 26);
    }
    g.fillStyle(0xb03a3a, 1);
    g.fillRect(x - w / 2, groundY - h - 30, w, 6);
    // crates
    g.fillStyle(0x9a6b3f, 1);
    g.fillRoundedRect(x + w / 2 - 18, groundY - 40, 44, 40, 4);
    g.lineStyle(2, 0x6b4a30, 1);
    g.strokeRoundedRect(x + w / 2 - 18, groundY - 40, 44, 40, 4);
    // sign
    g.fillStyle(0x2a1b10, 1);
    g.fillRoundedRect(x - 54, groundY - h - 66, 108, 32, 7);
    g.lineStyle(2, PALETTE.gold, 0.7);
    g.strokeRoundedRect(x - 54, groundY - h - 66, 108, 32, 7);
    this.add.text(x, groundY - h - 50, label, tx(15, '#ffe9a8', true)).setOrigin(0.5).setDepth(6);
  }

  private drawLantern(x: number, groundY: number, index: number): void {
    const g = this.add.graphics().setDepth(7);
    g.fillStyle(0x5b4028, 1);
    g.fillRect(x - 3, groundY - 110, 6, 110);
    g.fillStyle(0x3b2a1a, 1);
    g.fillRect(x - 16, groundY - 118, 32, 8);
    const glow = this.add.circle(x, groundY - 100, 22, 0xffd166, 0.22).setDepth(7);
    g.fillStyle(0xffca6b, 1);
    g.fillRoundedRect(x - 12, groundY - 106, 24, 26, 6);
    g.lineStyle(2, 0x8a5a2b, 1);
    g.strokeRoundedRect(x - 12, groundY - 106, 24, 26, 6);
    this.tweens.add({
      targets: glow,
      alpha: { from: 0.18, to: 0.34 },
      duration: 1200 + index * 120,
      yoyo: true,
      repeat: -1,
    });
  }

  private buildPlayer(): void {
    const def = characterSystem.klass;
    const ts = textureScale();
    this.player = this.physics.add
      .sprite(220, this.groundY - 90, `hero-${def.id}`)
      .setScale(ts)
      .setDepth(20);
    // Body sizes are expressed in texture pixels, which are DPR times larger.
    this.player.setSize(26 * view.dpr, 46 * view.dpr).setOffset(9 * view.dpr, 12 * view.dpr);
    this.player.setCollideWorldBounds(true);
    this.physics.add.collider(this.player, this.solids);
    this.shadow = this.add
      .image(this.player.x, this.groundY - 2, 'shadow')
      .setScale(ts)
      .setDepth(19)
      .setAlpha(0.8);
  }

  private buildInteractables(): void {
    // Teacher NPC
    const ts = textureScale();
    const teacher = this.add
      .sprite(760, this.groundY - 32, 'npc-teacher')
      .setScale(ts)
      .setDepth(15)
      .setOrigin(0.5, 1);
    this.tweens.add({
      targets: teacher,
      y: teacher.y - 4,
      duration: 1600,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    // Merchant NPC
    const merchant = this.add
      .sprite(1270, this.groundY - 28, 'npc-merchant')
      .setScale(ts)
      .setDepth(15)
      .setOrigin(0.5, 1);
    this.tweens.add({
      targets: merchant,
      y: merchant.y - 3,
      duration: 1400,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    // Portal
    const portal = this.add.image(2600, this.groundY - 74, 'portal').setScale(ts).setDepth(12);
    this.tweens.add({
      targets: portal,
      scaleX: { from: 0.98 * ts, to: 1.03 * ts },
      scaleY: { from: 0.99 * ts, to: 1.02 * ts },
      alpha: { from: 0.88, to: 1 },
      duration: 1400,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    this.add
      .text(2600, this.groundY - 152, '마을 밖 사냥터', tx(13, '#e9e2ff', true))
      .setOrigin(0.5)
      .setDepth(13);

    this.interactables = [
      { id: 'teacher', x: 760, y: this.groundY - 40, range: 130, label: '📖 한자 학당' },
      { id: 'merchant', x: 1270, y: this.groundY - 40, range: 130, label: '🛒 잡화점' },
      { id: 'portal', x: 2600, y: this.groundY - 60, range: 150, label: '🚪 필드로 이동' },
    ];
  }

  // ------------------------------------------------------------------- HUD
  private buildHud(width: number, height: number): void {
    this.hud = new Hud(this, 'STAGE 1 · 시작의 마을', this.uiRoot);
    this.hud.layout(width, height);
    this.refreshHud();
  }

  private refreshHud(): void {
    const data = characterSystem.data;
    if (!data) return;
    this.hud.update(data.player, characterSystem.klass, data.review.length);
  }

  private buildControls(width: number, height: number): void {
    this.contextBtn = new UiButton(this, width - 118, height - (this.touch ? 196 : 74), {
      width: 176,
      height: 50,
      label: '💬 대화',
      fontSize: 15,
      variant: 'gold',
      onClick: () => this.interact(),
    });
    this.contextBtn.setDepth(1100).setVisible(false);
    this.uiRoot.add(this.contextBtn);

    this.marker = this.add
      .text(0, 0, '▼', tx(20, '#ffe066', true))
      .setOrigin(0.5)
      .setDepth(30)
      .setVisible(false);
    this.tweens.add({
      targets: this.marker,
      alpha: { from: 1, to: 0.45 },
      scale: { from: 1, to: 1.18 },
      duration: 620,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    if (!this.touch) {
      this.uiRoot.add(
        this.add
          .text(16, height - 40, '← → / A D 이동   ·   Space 점프   ·   E 상호작용', {
            ...tx(12, '#eaf0ff'),
            backgroundColor: '#0b1026b0',
            padding: { x: 10, y: 6 },
          })
          .setDepth(950),
      );
      return;
    }

    this.makeHoldPad(width * 0.115, height - 92, 42, '◀', (down) => (this.moveLeft = down));
    this.makeHoldPad(width * 0.115 + 100, height - 92, 42, '▶', (down) => (this.moveRight = down));
    this.makeTapPad(width - 66, height - 96, 46, '▲', () => (this.jumpQueued = true));
  }

  private makeHoldPad(x: number, y: number, r: number, label: string, onChange: (down: boolean) => void): void {
    const c = this.add.circle(x, y, r, 0x0d1530, 0.55).setStrokeStyle(2, 0xffffff, 0.28).setDepth(1000);
    c.setInteractive(new Phaser.Geom.Circle(r, r, r), Phaser.Geom.Circle.Contains);
    this.uiRoot.add(c);
    this.uiRoot.add(this.add.text(x, y, label, tx(20, '#eef4ff', true)).setOrigin(0.5).setDepth(1001));
    c.on('pointerdown', () => {
      onChange(true);
      c.setFillStyle(0x2a3570, 0.85);
    });
    const release = () => {
      onChange(false);
      c.setFillStyle(0x0d1530, 0.55);
    };
    c.on('pointerup', release);
    c.on('pointerout', release);
    c.on('pointerupoutside', release);
  }

  private makeTapPad(x: number, y: number, r: number, label: string, onTap: () => void): void {
    const c = this.add.circle(x, y, r, 0x2a3570, 0.7).setStrokeStyle(2.5, PALETTE.gold, 0.75).setDepth(1000);
    c.setInteractive(new Phaser.Geom.Circle(r, r, r), Phaser.Geom.Circle.Contains);
    this.uiRoot.add(c);
    this.uiRoot.add(this.add.text(x, y, label, tx(24, '#ffe9a8', true)).setOrigin(0.5).setDepth(1001));
    c.on('pointerdown', () => {
      onTap();
      c.setFillStyle(0x3a468c, 0.9);
    });
    c.on('pointerup', () => c.setFillStyle(0x2a3570, 0.7));
    c.on('pointerout', () => c.setFillStyle(0x2a3570, 0.7));
  }

  // ---------------------------------------------------------------- camera
  /** Places the camera on the player without easing (scene start). */
  private snapCameraToPlayer(): void {
    const cam = this.cameras.main;
    cam.scrollX = cam.clampX(this.player.x - cam.width / 2);
    cam.scrollY = cam.clampY(this.player.y - cam.height / 2);
    this.pinUiToCamera();
  }

  /**
   * Deadzone follow, replacing startFollow/setDeadzone so the UI layer and the
   * camera agree on the exact scroll value for this frame (no one-frame jitter).
   */
  private followPlayer(): void {
    const cam = this.cameras.main;
    const centerX = cam.scrollX + cam.width / 2;
    const centerY = cam.scrollY + cam.height / 2;
    let targetX = cam.scrollX;
    let targetY = cam.scrollY;
    const px = this.player.x;
    const py = this.player.y;
    if (px < centerX - 80) targetX -= centerX - 80 - px;
    else if (px > centerX + 80) targetX += px - centerX - 80;
    if (py < centerY - 45) targetY -= centerY - 45 - py;
    else if (py > centerY + 45) targetY += py - centerY - 45;
    cam.scrollX = cam.clampX(Phaser.Math.Linear(cam.scrollX, targetX, 0.14));
    cam.scrollY = cam.clampY(Phaser.Math.Linear(cam.scrollY, targetY, 0.14));
    this.pinUiToCamera();
  }

  /** Moves the UI layer to the camera's worldView origin. */
  private pinUiToCamera(): void {
    const cam = this.cameras.main;
    const off = cameraOffset(cam);
    this.bgRoot.setPosition(cam.scrollX + off.x, cam.scrollY + off.y);
    this.uiRoot.setPosition(cam.scrollX + off.x, cam.scrollY + off.y);
  }

  // --------------------------------------------------------------- movement
  update(): void {
    if (!this.player || this.transitioning) return;
    if (this.modal) {
      this.player.setVelocityX(0);
      return;
    }

    const keys = this.keys;
    if (keys) {
      const left = keys.LEFT.isDown || keys.A.isDown || this.moveLeft;
      const right = keys.RIGHT.isDown || keys.D.isDown || this.moveRight;
      const speed = 255;
      if (left && !right) {
        this.player.setVelocityX(-speed);
        this.player.setFlipX(true);
      } else if (right && !left) {
        this.player.setVelocityX(speed);
        this.player.setFlipX(false);
      } else {
        this.player.setVelocityX(0);
      }

      const body = this.player.body as Phaser.Physics.Arcade.Body;
      const onGround = body.blocked.down || body.touching.down;
      const wantsJump =
        Phaser.Input.Keyboard.JustDown(keys.UP) || Phaser.Input.Keyboard.JustDown(keys.W) || this.jumpQueued;
      if (wantsJump && onGround) {
        this.player.setVelocityY(-640);
      }
      this.jumpQueued = false;

      if (this.shadow) this.shadow.setPosition(this.player.x, this.groundY - 2);
    }
    this.followPlayer();
    this.updateNearest();
  }

  private updateNearest(): void {
    let best: Interactable | null = null;
    let bestDist = Number.POSITIVE_INFINITY;
    for (const target of this.interactables) {
      const d = Phaser.Math.Distance.Between(this.player.x, this.player.y, target.x, target.y);
      if (d <= target.range && d < bestDist) {
        best = target;
        bestDist = d;
      }
    }
    if (best?.id === this.nearest?.id) return;
    this.nearest = best;
    if (this.contextBtn) {
      if (best) {
        this.contextBtn.setLabel(best.label);
        this.contextBtn.setVisible(true);
        this.contextBtn.setAlpha(0);
        this.tweens.add({ targets: this.contextBtn, alpha: 1, duration: 160 });
      } else {
        this.contextBtn.setVisible(false);
      }
    }
    if (this.marker) {
      if (best) {
        this.marker.setPosition(best.x, best.y - 92).setVisible(true);
      } else {
        this.marker.setVisible(false);
      }
    }
  }

  private interact(): void {
    if (this.modal) return;
    const target = this.nearest;
    if (!target) return;
    if (target.id === 'teacher') this.openStudyModal();
    else if (target.id === 'merchant') this.openShopModal();
    else this.goToField();
  }

  private goToField(): void {
    if (this.transitioning) return;
    this.transitioning = true;
    this.contextBtn?.setVisible(false);
    this.cameras.main.fadeOut(320, 6, 10, 24);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start('FieldScene', { fromVillage: true });
    });
  }

  // --------------------------------------------------------------- modals
  private modalShell(w: number, h: number): Phaser.GameObjects.Container {
    const { width, height } = view;
    // Keep the modal in world space, pinned to the camera: children of a
    // scrollFactor(0) container are still hit-tested with their own
    // scrollFactor, so buttons would not receive clicks. The UI layer origin is
    // the camera's worldView origin, which accounts for the DPR camera zoom.
    const root = this.add.container(this.uiRoot.x, this.uiRoot.y).setDepth(2000).setAlpha(0);
    const backdrop = this.add
      .rectangle(width / 2, height / 2, width, height, 0x03050e, 0.8)
      .setInteractive();
    backdrop.on('pointerdown', () => {
      /* swallow taps behind the modal */
    });
    root.add(backdrop);

    const panel = this.add.container(width / 2, height / 2);
    const frame = this.add.graphics();
    drawPanel(frame, w, h, { radius: 22, fill: 0x101733, border: PALETTE.border, alpha: 0.99 });
    frame.setPosition(-w / 2, -h / 2);
    const accent = this.add.graphics();
    accent.fillStyle(PALETTE.gold, 0.9);
    accent.fillRoundedRect(-w / 2 + 26, -h / 2 + 2, w - 52, 3, 2);
    panel.add([frame, accent]);

    root.add(panel);
    this.modal = root;
    this.physics.pause();
    this.moveLeft = false;
    this.moveRight = false;
    this.tweens.add({ targets: root, alpha: 1, duration: 160 });
    return panel;
  }

  private closeModal(): void {
    if (!this.modal) return;
    const modal = this.modal;
    this.modal = null;
    this.tweens.add({
      targets: modal,
      alpha: 0,
      duration: 130,
      onComplete: () => modal.destroy(true),
    });
    this.physics.resume();
  }

  private showToast(message: string, color = '#7cf0c8'): void {
    const { width } = view;
    const toastY = width < 700 ? 168 : 132;
    const toast = this.add
      .text(width / 2, toastY, message, {
        ...tx(14, color, true),
        backgroundColor: '#0b1026cc',
        padding: { x: 16, y: 9 },
        align: 'center',
        wordWrap: { width: Math.min(width - 40, 620) },
      })
      .setOrigin(0.5)
      .setDepth(1900)
      .setAlpha(0);
    this.uiRoot.add(toast);
    this.tweens.add({
      targets: toast,
      alpha: 1,
      y: toastY - 10,
      duration: 220,
      yoyo: true,
      hold: 2100,
      onComplete: () => toast.destroy(),
    });
  }

  // ------------------------------------------------------------ study modal
  private openStudyModal(): void {
    if (this.modal) return;
    const { width, height } = view;
    const compact = width < 760;
    const cols = compact ? 2 : 5;
    const perPage = compact ? 4 : 10;
    const rows = perPage / cols;
    const panelW = Math.min(width - 20, compact ? 388 : 1120);
    const pad = compact ? 16 : 22;
    const gap = compact ? 8 : 10;
    const cardW = (panelW - pad * 2 - gap * (cols - 1)) / cols;
    const cardH = compact ? Math.min(200, Math.round((height - 300) / 2)) : 226;
    const headerH = compact ? 78 : 88;
    const footerH = 58;
    const panelH = headerH + cardH * rows + gap * (rows - 1) + footerH + pad;

    const panel = this.modalShell(panelW, panelH);
    const top = -panelH / 2;

    panel.add(
      this.add.text(-panelW / 2 + pad, top + 16, '📖 한자 학당', tx(compact ? 18 : 24, '#ffe9a8', true)),
    );
    panel.add(
      this.add.text(
        -panelW / 2 + pad,
        top + (compact ? 44 : 50),
        compact
          ? `${this.db.level} 기초 ${this.db.entries.length}자 · 음독·훈독·단어`
          : `${this.db.level} 기초 ${this.db.entries.length}자 · 교관이 음독·훈독·단어와 숙련도를 가르쳐 줍니다`,
        tx(compact ? 10 : 12, PALETTE.textDim),
      ),
    );

    const avg = characterSystem.averageMastery([...this.db.chars]);
    const avgChip = this.add.graphics();
    avgChip.fillStyle(0x1d2a55, 0.95);
    avgChip.fillRoundedRect(panelW / 2 - pad - 150, top + 20, 150, 30, 15);
    avgChip.lineStyle(1.5, PALETTE.goldDeep, 0.7);
    avgChip.strokeRoundedRect(panelW / 2 - pad - 150, top + 20, 150, 30, 15);
    panel.add(avgChip);
    panel.add(
      this.add
        .text(panelW / 2 - pad - 75, top + 35, `평균 숙련도 ${avg}%`, tx(compact ? 10 : 11, '#ffe9a8', true))
        .setOrigin(0.5),
    );

    const content = this.add.container(0, 0);
    panel.add(content);

    let page = 0;
    let reviewOnly = false;
    const reviewSet = new Set((characterSystem.data?.review ?? []).map((r) => r.kanji));
    const footerY = panelH / 2 - footerH / 2 - 2;

    const pageText = this.add.text(compact ? 0 : 0, footerY, '1 / 1', tx(12, PALETTE.textDim, true)).setOrigin(0.5);
    panel.add(pageText);

    const prevBtn = new UiButton(this, compact ? -44 : -90, footerY, {
      width: compact ? 40 : 52,
      height: 38,
      label: '◀',
      fontSize: 13,
      variant: 'ghost',
      onClick: () => {
        page -= 1;
        renderPage();
      },
    });
    const nextBtn = new UiButton(this, compact ? 44 : 90, footerY, {
      width: compact ? 40 : 52,
      height: 38,
      label: '▶',
      fontSize: 13,
      variant: 'ghost',
      onClick: () => {
        page += 1;
        renderPage();
      },
    });
    const closeBtn = new UiButton(this, panelW / 2 - pad - (compact ? 46 : 56), footerY, {
      width: compact ? 88 : 112,
      height: 40,
      label: '닫기 (E)',
      fontSize: compact ? 12 : 13,
      variant: 'gold',
      onClick: () => this.closeModal(),
    });
    const reviewBtn = new UiButton(this, -panelW / 2 + pad + (compact ? 40 : 66), footerY, {
      width: compact ? 78 : 130,
      height: 38,
      label: `복습 ${reviewSet.size}`,
      fontSize: compact ? 10 : 11,
      variant: 'ghost',
      onClick: () => {
        reviewOnly = !reviewOnly;
        page = 0;
        reviewBtn.setLabel(reviewOnly ? '전체 보기' : `복습 ${reviewSet.size}`);
        reviewBtn.setSelected(reviewOnly);
        renderPage();
      },
    });
    panel.add([prevBtn, nextBtn, closeBtn, reviewBtn]);

    const emptyText = this.add
      .text(0, top + headerH + cardH * 0.5, '복습할 한자가 아직 없습니다.\n전투에서 틀린 한자가 여기에 모입니다.', {
        ...tx(12, PALETTE.textDim),
        align: 'center',
        lineSpacing: 6,
      })
      .setOrigin(0.5)
      .setVisible(false);
    panel.add(emptyText);

    const gridW = cardW * cols + gap * (cols - 1);
    const startX = -gridW / 2 + cardW / 2;
    const startY = top + headerH + cardH / 2;

    const renderPage = () => {
      content.removeAll(true);
      const list = reviewOnly
        ? [...this.db.entries].filter((e) => reviewSet.has(e.char))
        : [...this.db.entries];
      const pages = Math.max(1, Math.ceil(list.length / perPage));
      if (page < 0) page = pages - 1;
      if (page >= pages) page = 0;
      prevBtn.setEnabled(pages > 1);
      nextBtn.setEnabled(pages > 1);
      pageText.setText(`${page + 1} / ${pages}`);
      emptyText.setVisible(list.length === 0);
      const entries = list.slice(page * perPage, page * perPage + perPage);
      entries.forEach((entry, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const cx = startX + col * (cardW + gap);
        const cy = startY + row * (cardH + gap);
        content.add(this.kanjiCard(cx, cy, cardW, cardH, entry, compact));
      });
    };
    renderPage();
  }

  private kanjiCard(
    cx: number,
    cy: number,
    w: number,
    h: number,
    entry: { char: string; on: string[]; kun: string[]; meaning: string; words: { word: string; reading: string; meaning: string }[] },
    compact: boolean,
  ): Phaser.GameObjects.Container {
    const c = this.add.container(cx, cy);
    const g = this.add.graphics();
    g.fillStyle(0x18213f, 1);
    g.fillRoundedRect(-w / 2, -h / 2, w, h, 12);
    g.lineStyle(1.5, PALETTE.borderSoft, 1);
    g.strokeRoundedRect(-w / 2, -h / 2, w, h, 12);
    g.fillStyle(0x243066, 0.9);
    g.fillRoundedRect(-w / 2 + 8, -h / 2 + 8, w - 16, h * 0.38, 8);
    c.add(g);

    c.add(this.add.text(0, -h / 2 + 12 + h * 0.17, entry.char, tx(compact ? 34 : 42, '#ffffff', true)).setOrigin(0.5));

    const mastery = characterSystem.masteryOf(entry.char);
    const lineY = -h / 2 + h * 0.44;
    const lineH = compact ? 17 : 19;
    c.add(
      this.add.text(-w / 2 + 10, lineY, `음독 ${entry.on.join(' · ')}`, tx(compact ? 10 : 11, '#ffd166')).setOrigin(0, 0),
    );
    c.add(
      this.add.text(-w / 2 + 10, lineY + lineH, `훈독 ${entry.kun.join(' · ')}`, tx(compact ? 10 : 11, '#9fd8ff')).setOrigin(0, 0),
    );
    c.add(
      this.add
        .text(-w / 2 + 10, lineY + lineH * 2, `뜻 ${entry.meaning}`, {
          ...tx(compact ? 10 : 11, '#eef3ff'),
          wordWrap: { width: w - 20, useAdvancedWrap: true },
        })
        .setOrigin(0, 0),
    );

    const word = entry.words[0];
    c.add(
      this.add
        .text(-w / 2 + 10, h / 2 - 52, `${word.word} · ${word.reading}`, {
          ...tx(compact ? 9.5 : 10.5, PALETTE.textDim),
          wordWrap: { width: w - 20, useAdvancedWrap: true },
        })
        .setOrigin(0, 0),
    );

    const barW = w - 20;
    const barY = h / 2 - 26;
    const bar = this.add.graphics();
    bar.fillStyle(0x0a0f22, 1);
    bar.fillRoundedRect(-w / 2 + 10, barY, barW, 10, 5);
    bar.fillStyle(mastery >= 80 ? PALETTE.green : mastery >= 40 ? PALETTE.gold : 0x5b6ba8, 1);
    bar.fillRoundedRect(-w / 2 + 10, barY, Math.max(mastery > 0 ? 6 : 0, (barW * mastery) / 100), 10, 5);
    c.add(bar);
    c.add(
      this.add
        .text(w / 2 - 10, barY - 4, `${mastery}%`, tx(compact ? 9 : 10, PALETTE.textDim, true))
        .setOrigin(1, 1),
    );
    return c;
  }

  // ------------------------------------------------------------- shop modal
  private openShopModal(): void {
    if (this.modal) return;
    const { width, height } = view;
    const compact = width < 760;
    const panelW = Math.min(width - 20, 660);
    const panelH = Math.min(height - 40, compact ? 468 : 452);
    const panel = this.modalShell(panelW, panelH);
    const top = -panelH / 2;

    panel.add(this.add.text(-panelW / 2 + 22, top + 18, '🛒 잡화점', tx(compact ? 19 : 24, '#ffe9a8', true)));
    panel.add(
      this.add.text(-panelW / 2 + 22, top + (compact ? 48 : 52), '여행자에게 필요한 물건을 팝니다', tx(11, PALETTE.textDim)),
    );

    const goldText = this.add
      .text(panelW / 2 - 22, top + 24, `보유 골드  ${characterSystem.player.gold} G`, tx(compact ? 12 : 14, '#ffe9a8', true))
      .setOrigin(1, 0);
    panel.add(goldText);

    const rows = [
      {
        name: '체력 물약',
        desc: 'HP를 40 회복합니다',
        price: 12,
        buy: () => {
          characterSystem.healHp(40);
          return true;
        },
      },
      {
        name: '마나 물약',
        desc: 'MP를 30 회복합니다',
        price: 12,
        buy: () => {
          characterSystem.restoreMp(30);
          return true;
        },
      },
      {
        name: '무기 강화',
        desc: '공격력 +3 (최대 5회)',
        price: 30,
        buy: () => {
          const p = characterSystem.player;
          if (p.weaponLevel >= 5) return false;
          p.weaponLevel += 1;
          p.atk += 3;
          return true;
        },
      },
    ];

    const rowH = compact ? 82 : 88;
    const firstY = top + (compact ? 92 : 100);

    const refresh = () => {
      goldText.setText(`보유 골드  ${characterSystem.player.gold} G`);
      this.refreshHud();
    };

    rows.forEach((item, i) => {
      const y = firstY + i * rowH;
      const row = this.add.container(0, y);
      const g = this.add.graphics();
      g.fillStyle(0x18213f, 1);
      g.fillRoundedRect(-panelW / 2 + 18, 0, panelW - 36, rowH - 12, 12);
      g.lineStyle(1, PALETTE.borderSoft, 0.9);
      g.strokeRoundedRect(-panelW / 2 + 18, 0, panelW - 36, rowH - 12, 12);
      row.add(g);
      row.add(
        this.add.text(-panelW / 2 + 36, 14, item.name, tx(compact ? 14 : 16, '#ffffff', true)),
      );
      row.add(
        this.add.text(-panelW / 2 + 36, 40, item.desc, tx(compact ? 10 : 11, PALETTE.textDim)),
      );
      row.add(
        this.add.text(-panelW / 2 + 36, 58, `${item.price} G`, tx(compact ? 10 : 11, '#ffd166', true)),
      );

      const isWeapon = item.name === '무기 강화';
      const maxed = isWeapon && characterSystem.player.weaponLevel >= 5;
      const buyBtn = new UiButton(this, panelW / 2 - 86, (rowH - 12) / 2, {
        width: 110,
        height: 42,
        label: maxed ? 'MAX' : `${item.price} G 구매`,
        fontSize: compact ? 11 : 12,
        variant: maxed ? 'ghost' : 'gold',
        enabled: !maxed,
        onClick: () => {
          if (maxed) return;
          const player = characterSystem.player;
          if (player.gold < item.price) {
            this.showToast('골드가 부족합니다.', '#ffb4b4');
            return;
          }
          characterSystem.spendGold(item.price);
          const ok = item.buy();
          if (!ok) {
            characterSystem.gainGold(item.price);
            this.showToast('더 이상 강화할 수 없습니다.', '#ffb4b4');
            return;
          }
          SaveSystem.save(characterSystem.data);
          refresh();
          this.hud.pingGold();
          this.showToast(`${item.name} 구매 완료!`, '#7cf0c8');
        },
      });
      row.add(buyBtn);
      panel.add(row);
    });

    panel.add(
      this.add
        .text(-panelW / 2 + 22, panelH / 2 - 24, '골드는 슬라임을 물리치면 얻습니다', tx(9.5, PALETTE.textFaint))
        .setOrigin(0, 0.5),
    );

    const close = new UiButton(this, panelW / 2 - 86, panelH / 2 - 24, {
      width: 150,
      height: 42,
      label: '닫기 (E)',
      fontSize: 13,
      variant: 'gold',
      onClick: () => this.closeModal(),
    });
    panel.add(close);
  }

  // ----------------------------------------------------------------- resize
  private onResize(): void {
    if (this.transitioning) return;
    this.resizeTimer?.remove();
    this.resizeTimer = this.time.delayedCall(260, () => {
      this.scene.restart();
    });
  }

}
