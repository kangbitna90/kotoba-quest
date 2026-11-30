import Phaser from 'phaser';
import { CLASSES, characterSystem, type ClassId, type ClassDef } from '../../systems/CharacterSystem';
import { SaveSystem } from '../../systems/SaveSystem';
import { KanjiDatabase } from '../../learning/KanjiDatabase';
import { UiButton } from '../../ui/UiButton';
import { FONT_FAMILY, PALETTE, darken, lighten, tx } from '../../ui/theme';
import { applyRetinaCamera, view } from '../../render/retina';

export class BootScene extends Phaser.Scene {
  private db = KanjiDatabase.instance;
  private root?: Phaser.GameObjects.Container;
  private selectedId: ClassId | null = null;
  private startBtn?: UiButton;
  private cards: ClassCard[] = [];
  private view: 'title' | 'select' | 'loading' | 'error' = 'loading';
  private resizeTimer?: Phaser.Time.TimerEvent;
  private errorMessage = '';

  constructor() {
    super('BootScene');
  }

  create(): void {
    document.getElementById('boot-splash')?.classList.add('hidden');
    this.buildTextures();
    this.cameras.main.setBackgroundColor('#070a18');
    // Fixed camera: anchor it so CSS coordinates map 1:1 onto the screen while
    // the canvas itself renders at device pixel density (see src/render/retina).
    applyRetinaCamera(this);

    this.scale.on('resize', this.handleResize, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.handleResize, this);
    });

    this.renderLoading();
    this.db
      .load()
      .then(() => {
        this.renderTitle();
      })
      .catch((err: unknown) => {
        this.errorMessage = err instanceof Error ? err.message : '알 수 없는 오류가 발생했습니다.';
        this.renderError();
      });
  }

  private handleResize(): void {
    this.resizeTimer?.remove();
    this.resizeTimer = this.time.delayedCall(220, () => {
      applyRetinaCamera(this);
      if (this.view === 'title') this.renderTitle();
      else if (this.view === 'select') this.renderSelect();
    });
  }

  private clearRoot(): void {
    this.root?.destroy(true);
    this.root = undefined;
    this.cards = [];
    this.startBtn = undefined;
  }

  // ---------------------------------------------------------------- loading
  private renderLoading(): void {
    this.view = 'loading';
    this.clearRoot();
    const { width, height } = view;
    const root = this.add.container(0, 0);
    this.root = root;
    root.add(
      this.add
        .text(width / 2, height / 2 - 20, '한자 학당 준비 중…', tx(18, PALETTE.textDim, true))
        .setOrigin(0.5),
    );
    const g = this.add.graphics();
    g.fillStyle(0x1b2550, 1);
    g.fillRoundedRect(width / 2 - 120, height / 2 + 20, 240, 8, 4);
    g.fillStyle(PALETTE.gold, 1);
    g.fillRoundedRect(width / 2 - 120, height / 2 + 20, 120, 8, 4);
    root.add(g);
  }

  private renderError(): void {
    this.view = 'error';
    this.clearRoot();
    const { width, height } = view;
    const root = this.add.container(0, 0);
    this.root = root;
    root.add(
      this.add.text(width / 2, height / 2 - 40, '한자 데이터를 불러오지 못했습니다', tx(20, '#ffb4b4', true)).setOrigin(0.5),
    );
    root.add(this.add.text(width / 2, height / 2 + 4, this.errorMessage, tx(13, PALETTE.textDim)).setOrigin(0.5));
    const retry = new UiButton(this, width / 2, height / 2 + 80, {
      width: 200,
      height: 52,
      label: '다시 시도',
      variant: 'gold',
      onClick: () => window.location.reload(),
    });
    root.add(retry);
  }

  // ------------------------------------------------------------------ title
  private renderTitle(): void {
    this.view = 'title';
    this.clearRoot();
    const { width, height } = view;
    const narrow = width < 700;
    const root = this.add.container(0, 0);
    this.root = root;

    this.paintSky(root, width, height, 0x0a1030, 0x243066);

    // Stars
    for (let i = 0; i < 70; i++) {
      const star = this.add.circle(
        Phaser.Math.Between(0, width),
        Phaser.Math.Between(0, Math.round(height * 0.72)),
        Phaser.Math.FloatBetween(0.6, 1.8),
        0xffffff,
        Phaser.Math.FloatBetween(0.15, 0.8),
      );
      root.add(star);
      this.tweens.add({
        targets: star,
        alpha: { from: star.alpha, to: star.alpha * 0.25 },
        duration: Phaser.Math.Between(1400, 3600),
        yoyo: true,
        repeat: -1,
      });
    }

    // Moon
    const moon = this.add.circle(width * 0.78, height * 0.2, narrow ? 38 : 56, 0xfff1c9, 0.92);
    const moonGlow = this.add.circle(width * 0.78, height * 0.2, (narrow ? 38 : 56) * 1.6, 0xffe9a8, 0.09);
    root.add([moonGlow, moon]);

    // Floating kanji backdrop
    const chars = this.db.chars.length ? this.db.chars : ['食', '水', '火', '木', '日', '月', '山', '川', '人', '口'];
    chars.forEach((char, i) => {
      const t = this.add
        .text(
          (width / (chars.length + 1)) * (i + 1) + Phaser.Math.Between(-18, 18),
          Phaser.Math.Between(Math.round(height * 0.42), Math.round(height * 0.78)),
          char,
          tx(narrow ? 34 : 48, '#8ea6ff'),
        )
        .setOrigin(0.5)
        .setAlpha(0.13);
      root.add(t);
      this.tweens.add({
        targets: t,
        y: t.y - Phaser.Math.Between(12, 30),
        duration: Phaser.Math.Between(2600, 4200),
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
        delay: i * 120,
      });
    });

    // Ground silhouette
    const ground = this.add.graphics();
    ground.fillStyle(0x060a18, 1);
    ground.fillRect(0, height - 120, width, 120);
    ground.fillStyle(0x0e1530, 1);
    ground.beginPath();
    ground.moveTo(0, height - 120);
    for (let x = 0; x <= width; x += 40) {
      ground.lineTo(x, height - 120 - Math.sin(x * 0.012) * 14 - 10);
    }
    ground.lineTo(width, height - 120);
    ground.closePath();
    ground.fillPath();
    root.add(ground);

    const titleSize = narrow ? 46 : 76;
    const title = this.add
      .text(width / 2, height * 0.24, 'KOTOBA QUEST', {
        fontFamily: FONT_FAMILY,
        fontSize: `${titleSize}px`,
        color: '#ffe9a8',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setShadow(0, 6, '#000000', 18, true, true);
    root.add(title);

    const line = this.add.graphics();
    line.fillStyle(PALETTE.gold, 0.85);
    line.fillRoundedRect(width / 2 - (narrow ? 90 : 150), height * 0.24 + titleSize * 0.62, narrow ? 180 : 300, 3, 2);
    root.add(line);

    root.add(
      this.add
        .text(width / 2, height * 0.24 + titleSize * 0.62 + 18, '한자로 싸우는 일본어 RPG', tx(narrow ? 15 : 20, '#c9d6ff'))
        .setOrigin(0.5),
    );
    root.add(
      this.add
        .text(width / 2, height * 0.24 + titleSize * 0.62 + (narrow ? 46 : 54), 'STAGE 1 · 시작의 마을   |   STAGE 2 · 마을 밖 사냥터', tx(narrow ? 10 : 12, PALETTE.textFaint))
        .setOrigin(0.5),
    );

    const hasSave = SaveSystem.hasSave();
    const btnY = height * 0.66;
    const startBtn = new UiButton(this, width / 2, btnY, {
      width: narrow ? 240 : 300,
      height: narrow ? 58 : 64,
      label: '모험 시작',
      fontSize: narrow ? 19 : 22,
      variant: 'gold',
      onClick: () => this.renderSelect(),
    });
    root.add(startBtn);

    if (hasSave) {
      const saved = SaveSystem.load();
      const cls = saved ? CLASSES.find((c) => c.id === saved.player.classId) : undefined;
      const continueBtn = new UiButton(this, width / 2, btnY + (narrow ? 74 : 82), {
        width: narrow ? 240 : 300,
        height: 48,
        label: `이어하기 · ${cls?.emoji ?? ''} ${cls?.name ?? ''} Lv.${saved?.player.level ?? 1}`,
        fontSize: 15,
        variant: 'ghost',
        onClick: () => {
          const data = SaveSystem.load();
          if (!data) return;
          characterSystem.load(data);
          this.cameras.main.fadeOut(260, 5, 8, 18);
          this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
            this.scene.start('VillageScene', { fromBoot: true });
          });
        },
      });
      root.add(continueBtn);
    }

    root.add(
      this.add
        .text(width / 2, height - 26, `한자 ${this.db.entries.length}자 · ${this.db.level} · 모바일/PC 지원`, tx(11, '#5f6f99'))
        .setOrigin(0.5),
    );
  }

  // ----------------------------------------------------------------- select
  private renderSelect(): void {
    this.view = 'select';
    this.clearRoot();
    const { width, height } = view;
    const narrow = width < 760;
    const root = this.add.container(0, 0);
    this.root = root;

    this.paintSky(root, width, height, 0x080d24, 0x1b2550);

    root.add(
      this.add
        .text(width / 2, 26, '모험가를 선택하세요', tx(narrow ? 22 : 30, '#ffe9a8', true))
        .setOrigin(0.5, 0),
    );
    root.add(
      this.add
        .text(width / 2, narrow ? 60 : 70, '직업마다 전용 스킬과 성장 방식이 다릅니다', tx(narrow ? 12 : 14, PALETTE.textDim))
        .setOrigin(0.5, 0),
    );

    const cols = narrow ? 2 : 3;
    const gap = narrow ? 10 : 16;
    const areaW = Math.min(width - (narrow ? 24 : 80), 1060);
    const cardW = (areaW - gap * (cols - 1)) / cols;
    const rows = Math.ceil(CLASSES.length / cols);
    const top = narrow ? 96 : 110;
    const bottomSpace = narrow ? 96 : 104;
    const availH = height - top - bottomSpace;
    // Let the cards use the free height on tall phones instead of leaving a gap
    // above the footer; short screens still shrink them.
    const cardH = Math.min(narrow ? 206 : 226, (availH - gap * (rows - 1)) / rows);
    const gridW = cardW * cols + gap * (cols - 1);
    const startX = width / 2 - gridW / 2 + cardW / 2;
    const startY = top + cardH / 2;

    CLASSES.forEach((def, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const card = new ClassCard(
        this,
        startX + col * (cardW + gap),
        startY + row * (cardH + gap),
        cardW,
        cardH,
        def,
        () => this.selectClass(def.id),
      );
      if (this.selectedId === def.id) card.setSelected(true);
      this.cards.push(card);
      root.add(card);
    });

    // Narrow screens keep the back button as a compact square on the far left so
    // it never runs into the wide primary button next to it.
    const footerY = height - (narrow ? 46 : 48);
    const backBtn = new UiButton(this, narrow ? 34 : 100, footerY, {
      width: narrow ? 46 : 140,
      height: narrow ? 46 : 44,
      label: narrow ? '←' : '← 돌아가기',
      fontSize: narrow ? 20 : 14,
      padding: narrow ? 0 : 16,
      variant: 'ghost',
      onClick: () => this.renderTitle(),
    });
    root.add(backBtn);

    this.startBtn = new UiButton(this, width / 2 + (narrow ? 14 : 0), footerY, {
      // Leaves room for the back button even on a 320 px wide screen.
      width: narrow ? Math.min(246, width - 120) : 260,
      height: narrow ? 54 : 58,
      label: '모험가를 선택하세요',
      fontSize: narrow ? 15 : 18,
      variant: 'gold',
      enabled: false,
      onClick: () => this.beginAdventure(),
    });
    root.add(this.startBtn);
  }

  private selectClass(id: ClassId): void {
    this.selectedId = id;
    const def = CLASSES.find((c) => c.id === id)!;
    this.cards.forEach((card) => card.setSelected(card.classDef.id === id));
    if (this.startBtn) {
      this.startBtn.setLabel(`${def.emoji} ${def.name}로 시작`);
      this.startBtn.setEnabled(true);
      this.startBtn.pulse();
    }
  }

  private beginAdventure(): void {
    if (!this.selectedId) return;
    characterSystem.newGame(this.selectedId);
    SaveSystem.save(characterSystem.data);
    this.cameras.main.fadeOut(300, 5, 8, 18);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start('VillageScene', { fromBoot: true });
    });
  }

  private paintSky(root: Phaser.GameObjects.Container, width: number, height: number, top: number, bottom: number): void {
    const g = this.add.graphics();
    const steps = 32;
    for (let i = 0; i < steps; i++) {
      const c = Phaser.Display.Color.Interpolate.ColorWithColor(
        Phaser.Display.Color.ValueToColor(top),
        Phaser.Display.Color.ValueToColor(bottom),
        steps - 1,
        i,
      );
      g.fillStyle(Phaser.Display.Color.GetColor(c.r, c.g, c.b), 1);
      g.fillRect(0, (height / steps) * i, width, height / steps + 1);
    }
    root.add(g);
  }

  // -------------------------------------------------------------- textures
  /**
   * Bakes a Graphics drawing into a texture at device resolution, so sprites are
   * sampled at DPR pixels instead of being magnified from a 1x bitmap. Sprites
   * using these textures are scaled by `textureScale()` to keep their CSS size.
   */
  private bake(g: Phaser.GameObjects.Graphics, key: string, w: number, h: number): void {
    const dpr = view.dpr;
    g.setScale(dpr);
    g.generateTexture(key, Math.ceil(w * dpr), Math.ceil(h * dpr));
    g.setScale(1);
  }

  buildTextures(): void {
    if (this.textures.exists('hero-warrior')) {
      // Textures survive scene restarts.
      if (!this.textures.exists('portal')) this.drawPortal();
      return;
    }
    const g = this.make.graphics({ x: 0, y: 0 });

    for (const cls of CLASSES) {
      this.drawHero(g, cls);
    }
    this.drawSlime(g, 'slime-forest', 0x5ed37a, 0x2fa35a, 0x1c6b3c);
    this.drawSlime(g, 'slime-water', 0x4fc3f7, 0x1f7fa8, 0x0f4f6b);
    this.drawSlime(g, 'slime-fire', 0xff8a5c, 0xc0392b, 0x7d1f16);
    this.drawSlime(g, 'slime-night', 0x9b7bff, 0x5b3bbf, 0x2e1d6b);
    this.drawGround(g);
    this.drawNpc(g, 'npc-teacher', 0x4b3a8f, 0xffe08a, true);
    this.drawNpc(g, 'npc-merchant', 0x8a5a2b, 0xffd166, false);
    this.drawSlash(g);
    this.drawSpark(g);
    this.drawShadow(g);
    g.destroy();
    this.drawPortal();
  }

  private drawHero(g: Phaser.GameObjects.Graphics, cls: ClassDef): void {
    g.clear();
    const color = cls.color;
    const dark = darken(color, 0.45);
    const light = lighten(color, 0.3);

    // Cape
    g.fillStyle(dark, 1);
    g.fillRoundedRect(5, 24, 36, 33, 10);
    // Legs
    g.fillStyle(0x2a2740, 1);
    g.fillRoundedRect(14, 48, 8, 13, 3);
    g.fillRoundedRect(24, 48, 8, 13, 3);
    // Body
    g.fillStyle(color, 1);
    g.fillRoundedRect(12, 25, 22, 28, 8);
    g.fillStyle(light, 0.95);
    g.fillRoundedRect(15, 28, 6, 18, 3);
    // Belt
    g.fillStyle(0x1b1830, 1);
    g.fillRect(12, 44, 22, 4);
    // Head
    g.fillStyle(0xffd7b0, 1);
    g.fillCircle(23, 15, 11);
    // Hair
    g.fillStyle(0x231d33, 1);
    g.fillRoundedRect(11, 3, 24, 11, 6);
    g.fillRect(11, 9, 3, 9);
    g.fillRect(32, 9, 3, 9);
    // Eyes
    g.fillStyle(0x231d33, 1);
    g.fillRect(18, 15, 2.5, 4);
    g.fillRect(26, 15, 2.5, 4);
    // Cheeks
    g.fillStyle(0xff9e9e, 0.45);
    g.fillCircle(16.5, 21, 2);
    g.fillCircle(29.5, 21, 2);

    switch (cls.id) {
      case 'warrior':
        g.fillStyle(0xd7e2ff, 1);
        g.fillRect(37, 12, 4, 30);
        g.fillStyle(PALETTE.gold, 1);
        g.fillRect(33, 40, 12, 3);
        break;
      case 'mage':
        g.fillStyle(0x9c7bff, 1);
        g.fillRect(38, 14, 3, 30);
        g.fillStyle(0x8b6cff, 1);
        g.fillCircle(39.5, 11, 6);
        g.fillStyle(0xffffff, 0.6);
        g.fillCircle(37.5, 9, 2);
        break;
      case 'archer':
        g.lineStyle(2.5, 0x9a6a34, 1);
        g.beginPath();
        g.arc(41, 30, 13, -Math.PI / 2.2, Math.PI / 2.2, false);
        g.strokePath();
        g.lineStyle(1.2, 0xf2f4ff, 0.9);
        g.beginPath();
        g.moveTo(44, 18);
        g.lineTo(44, 42);
        g.strokePath();
        break;
      case 'rogue':
        g.fillStyle(0xe8eefc, 1);
        g.fillRect(37, 26, 3, 19);
        g.fillStyle(0xffd166, 1);
        g.fillRect(35, 24, 7, 3);
        break;
      case 'priest':
        g.lineStyle(3, 0xffe9a8, 0.95);
        g.beginPath();
        g.arc(23, 6, 7, 0, Math.PI * 2, false);
        g.strokePath();
        g.fillStyle(0xffe9a8, 1);
        g.fillRect(38, 16, 3, 30);
        g.fillRect(34, 22, 11, 3);
        break;
      case 'summoner':
        g.fillStyle(0x7cf0d8, 1);
        g.fillCircle(39, 22, 7);
        g.fillStyle(0xffffff, 0.7);
        g.fillCircle(37, 20, 2.4);
        break;
    }
    this.bake(g, `hero-${cls.id}`, 46, 64);
  }

  private drawSlime(
    g: Phaser.GameObjects.Graphics,
    key: string,
    color: number,
    accent: number,
    deep: number,
  ): void {
    g.clear();
    // Body
    g.fillStyle(deep, 1);
    g.fillEllipse(28, 30, 50, 34);
    g.fillStyle(accent, 1);
    g.fillEllipse(28, 28, 50, 32);
    g.fillStyle(color, 1);
    g.fillEllipse(28, 24, 46, 30);
    // Top bubble
    g.fillStyle(color, 1);
    g.fillEllipse(28, 16, 26, 24);
    // Shine
    g.fillStyle(0xffffff, 0.45);
    g.fillEllipse(18, 14, 10, 7);
    // Eyes
    g.fillStyle(0xffffff, 1);
    g.fillEllipse(20, 26, 10, 11);
    g.fillEllipse(36, 26, 10, 11);
    g.fillStyle(0x1b1430, 1);
    g.fillCircle(21, 27, 2.8);
    g.fillCircle(37, 27, 2.8);
    // Mouth
    g.fillStyle(0x1b1430, 0.85);
    g.fillEllipse(28, 35, 8, 4);
    this.bake(g, key, 56, 48);
  }

  private drawGround(g: Phaser.GameObjects.Graphics): void {
    g.clear();
    g.fillStyle(0x7ed08a, 1);
    g.fillRect(0, 0, 64, 14);
    g.fillStyle(0x5cba6f, 1);
    g.fillRect(0, 10, 64, 6);
    // Grass blades
    g.fillStyle(0x8ee49b, 1);
    for (let i = 0; i < 8; i++) {
      const x = i * 8 + 2;
      g.beginPath();
      g.moveTo(x, 12);
      g.lineTo(x + 2.5, 2);
      g.lineTo(x + 5, 12);
      g.closePath();
      g.fillPath();
    }
    // Soil
    g.fillStyle(0x6b4a2f, 1);
    g.fillRect(0, 16, 64, 48);
    g.fillStyle(0x5a3b24, 1);
    g.fillRect(0, 16, 64, 3);
    g.fillStyle(0x7d5a3a, 0.7);
    for (let i = 0; i < 14; i++) {
      g.fillCircle((i * 17) % 64, 24 + ((i * 11) % 36), 1.6);
    }
    this.bake(g, 'ground-strip', 64, 64);
  }

  private drawNpc(
    g: Phaser.GameObjects.Graphics,
    key: string,
    robe: number,
    accent: number,
    teacher: boolean,
  ): void {
    g.clear();
    // Robe
    g.fillStyle(darken(robe, 0.35), 1);
    g.fillRoundedRect(6, 26, 32, 34, 10);
    g.fillStyle(robe, 1);
    g.fillRoundedRect(9, 26, 26, 32, 9);
    // Sash
    g.fillStyle(accent, 0.9);
    g.fillRect(9, 44, 26, 4);
    // Head
    g.fillStyle(0xffd7b0, 1);
    g.fillCircle(22, 16, 11);
    // Hair / hat
    if (teacher) {
      g.fillStyle(0x141026, 1);
      g.fillEllipse(22, 7, 30, 12);
      g.fillRect(12, 2, 20, 6);
      // Beard
      g.fillStyle(0xf2f2f2, 0.9);
      g.fillEllipse(22, 27, 12, 10);
    } else {
      g.fillStyle(0x8a3b2b, 1);
      g.fillRoundedRect(10, 4, 24, 9, 4);
      // Mustache
      g.fillStyle(0x3b2a1a, 1);
      g.fillEllipse(22, 23, 12, 4);
    }
    // Eyes
    g.fillStyle(0x231d33, 1);
    g.fillRect(17, 15, 2.5, 4);
    g.fillRect(25, 15, 2.5, 4);
    this.bake(g, key, 44, 64);
  }

  private drawSlash(g: Phaser.GameObjects.Graphics): void {
    g.clear();
    g.lineStyle(26, 0x9fd8ff, 0.18);
    g.beginPath();
    g.arc(80, 80, 58, Phaser.Math.DegToRad(-70), Phaser.Math.DegToRad(70), false);
    g.strokePath();
    g.lineStyle(12, 0xffffff, 0.95);
    g.beginPath();
    g.arc(80, 80, 58, Phaser.Math.DegToRad(-70), Phaser.Math.DegToRad(70), false);
    g.strokePath();
    g.lineStyle(3, 0xd8f0ff, 0.9);
    g.beginPath();
    g.arc(80, 80, 46, Phaser.Math.DegToRad(-62), Phaser.Math.DegToRad(62), false);
    g.strokePath();
    this.bake(g, 'slash', 160, 160);
  }

  private drawSpark(g: Phaser.GameObjects.Graphics): void {
    g.clear();
    g.fillStyle(0xffffff, 1);
    g.fillCircle(6, 6, 6);
    this.bake(g, 'spark', 12, 12);
  }

  private drawShadow(g: Phaser.GameObjects.Graphics): void {
    g.clear();
    g.fillStyle(0x000000, 0.28);
    g.fillEllipse(32, 8, 64, 16);
    this.bake(g, 'shadow', 64, 16);
  }

  private drawPortal(): void {
    const g = this.make.graphics({ x: 0, y: 0 });
    g.clear();
    // Frame
    g.fillStyle(0x2a1f5c, 1);
    g.fillRoundedRect(4, 6, 92, 134, 44);
    g.lineStyle(4, 0x8f7bff, 0.9);
    g.strokeRoundedRect(4, 6, 92, 134, 44);
    // Inner energy
    g.fillStyle(0x5b3bbf, 1);
    g.fillRoundedRect(14, 16, 72, 114, 36);
    g.fillStyle(0x7cf0d8, 0.75);
    g.fillEllipse(50, 74, 46, 84);
    g.fillStyle(0xd8fff8, 0.55);
    g.fillEllipse(50, 74, 22, 52);
    // Rune dots
    g.fillStyle(0xffe9a8, 0.9);
    for (let i = 0; i < 6; i++) {
      const angle = (Math.PI * 2 * i) / 6;
      g.fillCircle(50 + Math.cos(angle) * 34, 74 + Math.sin(angle) * 48, 2.4);
    }
    this.bake(g, 'portal', 100, 148);
    g.destroy();
  }
}

/** One selectable class card with hover and selection states. */class ClassCard extends Phaser.GameObjects.Container {
  readonly classDef: ClassDef;
  private bg: Phaser.GameObjects.Graphics;
  private readonly cardW: number;
  private readonly cardH: number;
  private selected = false;
  private hovered = false;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    w: number,
    h: number,
    def: ClassDef,
    onSelect: () => void,
  ) {
    super(scene, x, y);
    this.classDef = def;
    this.cardW = w;
    this.cardH = h;

    this.bg = scene.add.graphics();
    this.add(this.bg);

    const pad = 12;
    const emoji = scene.add.text(-w / 2 + pad, -h / 2 + 10, def.emoji, tx(Math.min(30, h * 0.16))).setOrigin(0, 0);
    const name = scene.add
      .text(-w / 2 + pad + 42, -h / 2 + 16, def.name, tx(Math.min(20, h * 0.1), '#ffffff', true))
      .setOrigin(0, 0);
    // Stack tagline and description from the measured text heights: on a narrow
    // card the name is as tall as on a wide one, and a wrapped tagline can take
    // two lines, so fixed offsets let them collide.
    const taglineTop = name.y - (-h / 2) + name.height + 2;
    const tagline = scene.add
      .text(-w / 2 + pad + 42, -h / 2 + taglineTop, def.tagline, {
        ...tx(Math.min(11, h * 0.055), '#b9c6f2'),
        wordWrap: { width: Math.max(40, w - pad * 2 - 42), useAdvancedWrap: true },
      })
      .setOrigin(0, 0);

    const descTop = Math.max(h * 0.28, taglineTop + tagline.height + 8);

    const desc = scene.add
      .text(-w / 2 + pad, -h / 2 + descTop, def.desc, {
        ...tx(Math.min(11, h * 0.055), PALETTE.textDim),
        wordWrap: { width: w - pad * 2, useAdvancedWrap: true },
        lineSpacing: 2,
      })
      .setOrigin(0, 0);

    const statY = h / 2 - 62;
    const stats = scene.add
      .text(
        -w / 2 + pad,
        statY,
        `HP ${def.base.hp}   MP ${def.base.mp}\nATK ${def.base.atk}   DEF ${def.base.def}   CRIT ${Math.round(def.base.crit * 100)}%`,
        { ...tx(Math.min(10, h * 0.05), '#9fb0e0'), lineSpacing: 3 },
      )
      .setOrigin(0, 0);

    const skillBgY = h / 2 - 26;
    const skillBar = scene.add.graphics();
    skillBar.fillStyle(def.color, 0.22);
    skillBar.fillRoundedRect(-w / 2 + pad, skillBgY - 2, w - pad * 2, 24, 8);
    skillBar.lineStyle(1, def.color, 0.6);
    skillBar.strokeRoundedRect(-w / 2 + pad, skillBgY - 2, w - pad * 2, 24, 8);
    const skill = scene.add
      .text(
        -w / 2 + pad + 8,
        skillBgY + 10,
        `${def.skill.emoji} ${def.skill.name} · MP ${def.skill.mp}`,
        tx(Math.min(10.5, h * 0.052), '#ffe9a8', true),
      )
      .setOrigin(0, 0.5);

    this.add([emoji, name, tagline, desc, stats, skillBar, skill]);
    this.redraw();

    this.setSize(w, h);
    this.setInteractive(new Phaser.Geom.Rectangle(-w / 2, -h / 2, w, h), Phaser.Geom.Rectangle.Contains);
    this.input!.cursor = 'pointer';
    this.on('pointerover', () => {
      this.hovered = true;
      this.redraw();
    });
    this.on('pointerout', () => {
      this.hovered = false;
      this.redraw();
    });
    this.on('pointerup', () => {
      onSelect();
    });

    scene.add.existing(this);
  }

  setSelected(value: boolean): void {
    this.selected = value;
    this.redraw();
  }

  private redraw(): void {
    const w = this.cardW;
    const h = this.cardH;
    const { bg } = this;
    bg.clear();
    const fill = this.selected ? 0x2a3570 : this.hovered ? 0x1f2a58 : 0x141c3a;
    bg.fillStyle(0x000000, 0.35);
    bg.fillRoundedRect(-w / 2 + 3, -h / 2 + 5, w, h, 16);
    bg.fillStyle(fill, 0.97);
    bg.fillRoundedRect(-w / 2, -h / 2, w, h, 16);
    bg.lineStyle(this.selected ? 3 : 1.5, this.selected ? PALETTE.gold : PALETTE.border, this.selected ? 1 : 0.75);
    bg.strokeRoundedRect(-w / 2, -h / 2, w, h, 16);
    // Colour band on top
    bg.fillStyle(this.classDef.color, 0.85);
    bg.fillRoundedRect(-w / 2 + 10, -h / 2 + 8, w - 20, 4, 2);
    bg.fillStyle(this.classDef.color, 0.16);
    bg.fillCircle(w / 2 - 28, -h / 2 + 28, 26);
    if (this.selected) {
      bg.fillStyle(PALETTE.gold, 1);
      bg.fillCircle(w / 2 - 18, -h / 2 + 18, 8);
    }
  }
}
