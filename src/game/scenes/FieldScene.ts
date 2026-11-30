import Phaser from 'phaser';
import { characterSystem } from '../../systems/CharacterSystem';
import { SaveSystem } from '../../systems/SaveSystem';
import { Hud } from '../../ui/Hud';
import { UiButton } from '../../ui/UiButton';
import { PALETTE, tx } from '../../ui/theme';
import { cameraOffset, textureScale, view } from '../../render/retina';
import { FIELD_SPAWNS, getSlimeType } from '../data/Enemies';

const WORLD_W = 3000;

interface FieldPortal {
  x: number;
  y: number;
  range: number;
  label: string;
}

export class FieldScene extends Phaser.Scene {
  private player!: Phaser.Physics.Arcade.Sprite;
  private solids: Phaser.GameObjects.GameObject[] = [];
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private hud!: Hud;
  private groundY = 600;
  private worldH = 800;
  private touch = false;
  private moveLeft = false;
  private moveRight = false;
  private jumpQueued = false;
  private transitioning = false;
  private shadow?: Phaser.GameObjects.Image;
  private slimes: Phaser.Physics.Arcade.Sprite[] = [];
  private slimeGroup!: Phaser.Physics.Arcade.Group;
  private portal!: FieldPortal;
  private contextBtn?: UiButton;
  private marker?: Phaser.GameObjects.Text;
  private nearestPortal = false;
  private remainingText?: Phaser.GameObjects.Text;
  private resizeTimer?: Phaser.Time.TimerEvent;
  private uiRoot!: Phaser.GameObjects.Container;
  private bgRoot!: Phaser.GameObjects.Container;
  private fromBattle = false;

  constructor() {
    super('FieldScene');
  }

  init(data: { fromBattle?: boolean }): void {
    this.fromBattle = data?.fromBattle === true;
  }

  create(): void {
    this.slimes = [];
    this.solids = [];
    this.transitioning = false;
    this.moveLeft = false;
    this.moveRight = false;
    this.jumpQueued = false;
    this.nearestPortal = false;

    const { width, height } = view;
    this.groundY = Math.max(560, height - 150);
    this.worldH = Math.max(height, this.groundY + 150);
    this.touch = this.sys.game.device.input.touch;

    this.physics.world.setBounds(0, 0, WORLD_W, this.worldH);
    this.cameras.main.setBounds(0, 0, WORLD_W, this.worldH);
    this.cameras.main.setBackgroundColor('#101a2e');
    this.physics.resume();
    // CSS-pixel world units rendered at DPR device pixels (see src/render/retina).
    this.cameras.main.setZoom(view.dpr);
    this.uiRoot = this.add.container(0, 0).setDepth(900);
    // Camera-anchored backdrop (sky, moon, fog) stays behind the world.
    this.bgRoot = this.add.container(0, 0).setDepth(-100);

    this.keys = this.input.keyboard!.addKeys('LEFT,RIGHT,A,D,SPACE,UP,W,E,ESC') as Record<
      string,
      Phaser.Input.Keyboard.Key
    >;
    this.input.keyboard!.on('keydown-E', () => {
      if (this.nearestPortal) this.returnToVillage();
    });
    this.input.keyboard!.on('keydown-SPACE', () => (this.jumpQueued = true));

    this.buildBackground(width);
    this.buildTerrain();
    this.buildProps();
    this.buildPortal();
    this.buildPlayer();
    this.buildSlimes();
    this.buildHud(width, height);
    this.buildControls(width, height);

    this.snapCameraToPlayer();
    this.cameras.main.fadeIn(380, 4, 8, 18);

    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
      this.tweens.killAll();
    });

    if (this.fromBattle) {
      this.time.delayedCall(400, () => this.showToast('승리의 기운이 남아 있습니다. 다음 슬라임을 찾아보세요!', '#7cf0c8'));
    } else {
      this.time.delayedCall(700, () => this.showToast('슬라임과 부딪히면 한자 배틀이 시작됩니다!', '#ffe9a8'));
    }
  }

  // ------------------------------------------------------------- background
  private buildBackground(width: number): void {
    const h = view.height;
    const off = cameraOffset(this.cameras.main);
    const sky = this.add.graphics().setDepth(-100);
    this.bgRoot.add(sky);
    const steps = 24;
    for (let i = 0; i < steps; i++) {
      const c = Phaser.Display.Color.Interpolate.ColorWithColor(
        Phaser.Display.Color.ValueToColor(0x0e1a33),
        Phaser.Display.Color.ValueToColor(0x3c5a6e),
        steps - 1,
        i,
      );
      sky.fillStyle(Phaser.Display.Color.GetColor(c.r, c.g, c.b), 1);
      sky.fillRect(0, (h / steps) * i, width, h / steps + 1);
    }

    // Moon
    this.bgRoot.add(this.add.circle(width * 0.2, h * 0.16, 42, 0xe8f0ff, 0.85).setDepth(-99));
    this.bgRoot.add(this.add.circle(width * 0.2, h * 0.16, 92, 0xe8f0ff, 0.07).setDepth(-99));

    // Distant forest silhouettes
    const far = this.add.graphics().setScrollFactor(0.15).setPosition(off.x, off.y).setDepth(-90);
    far.fillStyle(0x16263c, 0.85);
    for (let i = 0; i < 30; i++) {
      const x = i * 110;
      const hh = 150 + ((i * 47) % 110);
      far.fillTriangle(x - 70, this.groundY - 40, x, this.groundY - 40 - hh, x + 70, this.groundY - 40);
    }
    const mid = this.add.graphics().setScrollFactor(0.45).setPosition(off.x, off.y).setDepth(-70);
    mid.fillStyle(0x1d3348, 0.9);
    for (let i = 0; i < 26; i++) {
      const x = i * 130 + 40;
      const hh = 190 + ((i * 61) % 130);
      mid.fillTriangle(x - 80, this.groundY - 20, x, this.groundY - 20 - hh, x + 80, this.groundY - 20);
    }

    // Fireflies
    for (let i = 0; i < 22; i++) {
      const fly = this.add
        .circle(
          Phaser.Math.Between(60, width + 400) + off.x,
          Phaser.Math.Between(Math.round(h * 0.35), Math.round(h * 0.82)),
          Phaser.Math.FloatBetween(1.2, 2.6),
          0xfff2a8,
          0.85,
        )
        .setScrollFactor(0.7)
        .setDepth(-40);
      this.tweens.add({
        targets: fly,
        y: fly.y - Phaser.Math.Between(20, 60),
        x: fly.x + Phaser.Math.Between(-30, 30),
        alpha: { from: 0.2, to: 0.9 },
        duration: Phaser.Math.Between(1800, 3600),
        yoyo: true,
        repeat: -1,
        delay: i * 90,
        ease: 'Sine.easeInOut',
      });
    }

    // Fog band
    const fog = this.add.graphics().setDepth(-30);
    fog.fillStyle(0xbcd6e6, 0.06);
    fog.fillRect(0, this.groundY - 90, width, 110);
    this.bgRoot.add(fog);
  }

  private buildTerrain(): void {
    const groundH = this.worldH - this.groundY;
    const ground = this.add
      .tileSprite(0, this.groundY, WORLD_W, groundH, 'ground-strip')
      .setOrigin(0)
      .setTileScale(textureScale(), textureScale())
      .setDepth(0);
    ground.setTint(0x9fb6a8);
    const groundZone = this.add.zone(WORLD_W / 2, this.groundY + groundH / 2, WORLD_W, groundH);
    this.physics.add.existing(groundZone, true);
    this.solids.push(groundZone);

    this.addPlatform(700, this.groundY - 120, 180);
    this.addPlatform(1150, this.groundY - 210, 160);
    this.addPlatform(1750, this.groundY - 140, 200);
    this.addPlatform(2350, this.groundY - 200, 170);

    // Grass tufts
    for (let i = 0; i < 40; i++) {
      const x = 120 + i * 72;
      const g = this.add.graphics().setDepth(2);
      g.fillStyle(0x2f5c46, 0.9);
      g.fillTriangle(x, this.groundY, x + 6, this.groundY - 14, x + 12, this.groundY);
      g.fillTriangle(x + 8, this.groundY, x + 14, this.groundY - 10, x + 20, this.groundY);
    }
  }

  private addPlatform(x: number, top: number, w: number): void {
    const g = this.add.graphics().setDepth(6);
    g.fillStyle(0x4a3a2c, 1);
    g.fillRoundedRect(x - w / 2, top, w, 16, 6);
    g.fillStyle(0x6d563f, 1);
    g.fillRoundedRect(x - w / 2, top, w, 6, 4);
    g.fillStyle(0x2e241b, 1);
    const post = Math.max(24, this.groundY - (top + 16));
    g.fillRect(x - w / 2 + 14, top + 16, 8, post);
    g.fillRect(x + w / 2 - 22, top + 16, 8, post);
    g.fillStyle(0x1f1812, 1);
    g.fillRect(x - w / 2 + 11, top + 16, 14, 5);
    g.fillRect(x + w / 2 - 25, top + 16, 14, 5);

    const zone = this.add.zone(x, top + 8, w, 16);
    this.physics.add.existing(zone, true);
    const body = zone.body as Phaser.Physics.Arcade.StaticBody;
    body.checkCollision.down = false;
    body.checkCollision.left = false;
    body.checkCollision.right = false;
    this.solids.push(zone);
  }

  private buildProps(): void {
    // Dead trees
    for (let i = 0; i < 10; i++) {
      const x = 420 + i * 260 + ((i * 37) % 70);
      const g = this.add.graphics().setDepth(4);
      const h = 120 + ((i * 41) % 80);
      g.fillStyle(0x2b2a2f, 1);
      g.fillRect(x - 6, this.groundY - h, 12, h);
      g.fillStyle(0x24232a, 1);
      g.fillTriangle(x - 6, this.groundY - h + 30, x - 52, this.groundY - h - 10, x - 4, this.groundY - h + 6);
      g.fillTriangle(x + 6, this.groundY - h + 46, x + 58, this.groundY - h + 4, x + 4, this.groundY - h + 18);
    }
    // Rocks
    for (let i = 0; i < 14; i++) {
      const x = 300 + i * 190 + ((i * 53) % 90);
      const g = this.add.graphics().setDepth(3);
      const s = 16 + ((i * 29) % 16);
      g.fillStyle(0x3c4552, 1);
      g.fillEllipse(x, this.groundY - s / 2, s * 2, s);
      g.fillStyle(0x4e5968, 1);
      g.fillEllipse(x - s * 0.2, this.groundY - s / 2 - 2, s * 1.2, s * 0.6);
    }
    // Bones / warning sign
    const sign = this.add.graphics().setDepth(9);
    sign.fillStyle(0x4a3a2c, 1);
    sign.fillRect(880, this.groundY - 90, 10, 90);
    sign.fillStyle(0x6d563f, 1);
    sign.fillRoundedRect(806, this.groundY - 122, 158, 48, 8);
    this.add.text(885, this.groundY - 98, '사냥터', tx(14, '#1b120a', true)).setOrigin(0.5).setDepth(10);
  }

  private buildPortal(): void {
    const ts = textureScale();
    const portal = this.add.image(210, this.groundY - 62, 'portal').setDepth(11).setScale(0.82 * ts);
    this.tweens.add({
      targets: portal,
      alpha: { from: 0.8, to: 1 },
      scaleX: { from: 0.8 * ts, to: 0.86 * ts },
      duration: 1500,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    this.add
      .text(210, this.groundY - 138, '마을로 돌아가기', tx(12, '#dfe8ff', true))
      .setOrigin(0.5)
      .setDepth(12);
    this.portal = { x: 210, y: this.groundY - 60, range: 130, label: '🚪 마을로' };
  }

  private buildPlayer(): void {
    const def = characterSystem.klass;
    const spawnX = this.fromBattle ? 300 : 320;
    const ts = textureScale();
    this.player = this.physics.add
      .sprite(spawnX, this.groundY - 90, `hero-${def.id}`)
      .setScale(ts)
      .setDepth(20);
    this.player.setSize(26 * view.dpr, 46 * view.dpr).setOffset(9 * view.dpr, 12 * view.dpr);
    this.player.setCollideWorldBounds(true);
    this.physics.add.collider(this.player, this.solids);
    this.shadow = this.add
      .image(this.player.x, this.groundY - 2, 'shadow')
      .setScale(ts)
      .setDepth(19)
      .setAlpha(0.7);
  }

  private buildSlimes(): void {
    this.slimeGroup = this.physics.add.group();
    for (const spawn of FIELD_SPAWNS) {
      if (characterSystem.isDefeated(spawn.id)) continue;
      const type = getSlimeType(spawn.typeKey);
      const sprite = this.physics.add
        .sprite(spawn.x, this.groundY - 26, `slime-${type.key}`)
        .setScale(textureScale())
        .setDepth(18);
      sprite.setData('spawn', spawn);
      sprite.setData('typeKey', type.key);
      const body = sprite.body as Phaser.Physics.Arcade.Body;
      body.setSize(44 * view.dpr, 32 * view.dpr);
      body.setOffset(6 * view.dpr, 14 * view.dpr);
      body.setVelocityX(spawn.speed);
      body.setAllowGravity(true);
      body.setCollideWorldBounds(true);
      this.physics.add.collider(sprite, this.solids);
      this.slimeGroup.add(sprite);
      this.slimes.push(sprite);

      // Idle squash animation
      this.tweens.add({
        targets: sprite,
        scaleY: { from: 0.92 * textureScale(), to: 1.06 * textureScale() },
        scaleX: { from: 1.06 * textureScale(), to: 0.94 * textureScale() },
        duration: 620 + (spawn.x % 200),
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    }

    this.physics.add.overlap(this.player, this.slimeGroup, (_player, slime) => {
      this.encounter(slime as unknown as Phaser.Physics.Arcade.Sprite);
    });

    this.remainingText = this.add
      .text(view.width / 2, 108, '', {
        ...tx(12, '#ffe9a8', true),
        backgroundColor: '#0b1026cc',
        padding: { x: 12, y: 5 },
      })
      .setOrigin(0.5, 0)
      .setDepth(950);
    this.uiRoot.add(this.remainingText);
    this.updateRemaining();
  }

  private updateRemaining(): void {
    const total = FIELD_SPAWNS.length;
    const left = this.slimes.length;
    this.remainingText?.setText(`남은 슬라임  ${left} / ${total}`);
    if (left === 0) {
      this.remainingText?.setText('사냥터를 정화했습니다! 마을로 돌아가세요');
    }
  }

  // ------------------------------------------------------------------- HUD
  private buildHud(width: number, height: number): void {
    this.hud = new Hud(this, 'STAGE 2 · 마을 밖 사냥터', this.uiRoot);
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
      label: '🚪 마을로',
      fontSize: 15,
      variant: 'gold',
      onClick: () => this.returnToVillage(),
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

  private pinUiToCamera(): void {
    const cam = this.cameras.main;
    const off = cameraOffset(cam);
    this.bgRoot.setPosition(cam.scrollX + off.x, cam.scrollY + off.y);
    this.uiRoot.setPosition(cam.scrollX + off.x, cam.scrollY + off.y);
  }

  // --------------------------------------------------------------- movement
  update(): void {
    if (!this.player || this.transitioning) return;

    const keys = this.keys;
    if (keys) {
      const left = keys.LEFT.isDown || keys.A.isDown || this.moveLeft;
      const right = keys.RIGHT.isDown || keys.D.isDown || this.moveRight;
      const speed = 260;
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
      if (wantsJump && onGround) this.player.setVelocityY(-640);
      this.jumpQueued = false;
    }

    if (this.shadow) this.shadow.setPosition(this.player.x, this.groundY - 2);
    this.followPlayer();

    // Slime patrol
    for (const slime of this.slimes) {
      const spawn = slime.getData('spawn') as { minX: number; maxX: number; speed: number };
      const body = slime.body as Phaser.Physics.Arcade.Body;
      if (slime.x <= spawn.minX && body.velocity.x < 0) {
        body.setVelocityX(spawn.speed);
        slime.setFlipX(false);
      } else if (slime.x >= spawn.maxX && body.velocity.x > 0) {
        body.setVelocityX(-spawn.speed);
        slime.setFlipX(true);
      }
      if (slime.x < spawn.minX) body.setVelocityX(Math.abs(spawn.speed));
      if (slime.x > spawn.maxX) body.setVelocityX(-Math.abs(spawn.speed));
    }

    this.updatePortalProximity();
  }

  private updatePortalProximity(): void {
    const near = Phaser.Math.Distance.Between(this.player.x, this.player.y, this.portal.x, this.portal.y) < this.portal.range;
    if (near === this.nearestPortal) return;
    this.nearestPortal = near;
    if (this.contextBtn) {
      this.contextBtn.setVisible(near);
      if (near) {
        this.contextBtn.setAlpha(0);
        this.tweens.add({ targets: this.contextBtn, alpha: 1, duration: 160 });
      }
    }
    if (this.marker) {
      if (near) this.marker.setPosition(this.portal.x, this.portal.y - 96).setVisible(true);
      else this.marker.setVisible(false);
    }
  }

  private encounter(slime: Phaser.Physics.Arcade.Sprite): void {
    if (this.transitioning) return;
    this.transitioning = true;
    this.player.setVelocity(0, 0);
    const spawn = slime.getData('spawn') as { id: string; typeKey: string };
    const type = getSlimeType(spawn.typeKey);

    slime.setTint(0xffffff);
    this.cameras.main.flash(180, 255, 255, 255);
    this.cameras.main.shake(160, 0.004);
    const hit = this.add
      .text(slime.x, slime.y - 46, '!', tx(30, '#ffe066', true))
      .setOrigin(0.5)
      .setDepth(40);
    this.tweens.add({ targets: hit, y: hit.y - 26, alpha: 0, duration: 550, onComplete: () => hit.destroy() });

    this.time.delayedCall(420, () => {
      this.cameras.main.fadeOut(300, 4, 8, 18);
      this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
        this.scene.start('BattleScene', {
          slimeId: spawn.id,
          typeKey: spawn.typeKey,
          level: type.level,
        });
      });
    });
  }

  private returnToVillage(): void {
    if (this.transitioning) return;
    this.transitioning = true;
    SaveSystem.save(characterSystem.data);
    this.cameras.main.fadeOut(300, 6, 10, 24);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start('VillageScene', {});
    });
  }

  private showToast(message: string, color = '#7cf0c8'): void {
    const { width } = view;
    const toast = this.add
      .text(width / 2, 132, message, {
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
      y: 120,
      duration: 220,
      yoyo: true,
      hold: 1900,
      onComplete: () => toast.destroy(),
    });
  }

  private onResize(): void {
    if (this.transitioning) return;
    this.resizeTimer?.remove();
    this.resizeTimer = this.time.delayedCall(260, () => this.scene.restart());
  }
}
