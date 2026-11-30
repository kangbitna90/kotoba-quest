import Phaser from 'phaser';
import { characterSystem, type ClassDef } from '../../systems/CharacterSystem';
import { SaveSystem } from '../../systems/SaveSystem';
import { KanjiDatabase } from '../../learning/KanjiDatabase';
import { QuizEngine, type Quiz } from '../../learning/QuizEngine';
import { BarMeter } from '../../ui/Hud';
import { UiButton } from '../../ui/UiButton';
import { FONT_FAMILY, PALETTE, drawPanel, tx } from '../../ui/theme';
import { getSlimeType } from '../data/Enemies';
import { applyRetinaCamera, textureScale, view } from '../../render/retina';

interface BattleInitData {
  slimeId: string;
  typeKey: string;
  level: number;
}

type Phase = 'intro' | 'quiz' | 'skill' | 'anim' | 'result';

interface SkillOption {
  key: 'basic' | 'heavy' | 'class' | 'ultimate';
  label: string;
  detail: string;
  power: number;
  mp: number;
  kind: 'basic' | 'heavy' | 'class' | 'ultimate';
  enabled: boolean;
  reason?: string;
}

export class BattleScene extends Phaser.Scene {
  private battleData!: BattleInitData;
  private def!: ClassDef;
  private quizEngine!: QuizEngine;
  private quiz!: Quiz;
  private phase: Phase = 'intro';
  private busy = false;

  private playerSprite!: Phaser.GameObjects.Sprite;
  private enemySprite!: Phaser.GameObjects.Sprite;
  private content!: Phaser.GameObjects.Container;
  private feedback!: Phaser.GameObjects.Text;

  private playerX = 0;
  private enemyX = 0;
  private groundY = 0;
  private quizTop = 0;
  private quizH = 0;

  private enemyHp = 1;
  private enemyMaxHp = 1;
  private enemyAtk = 5;
  private enemyDef = 0;
  private enemyName = '';
  private rewardExp = 0;
  private rewardGold = 0;

  private hpMeter!: BarMeter;
  private mpMeter!: BarMeter;
  private gaugeMeter!: BarMeter;
  private enemyMeter!: BarMeter;
  private comboText?: Phaser.GameObjects.Text;
  private gaugeHint?: Phaser.GameObjects.Text;

  private correctThisBattle = 0;
  private answeredChars = new Set<string>();
  /** Skill-menu line showing the studied kanji's mastery bonus (verify hook). */
  public skillBonusLabel = '';

  constructor() {
    super('BattleScene');
  }

  init(data: BattleInitData): void {
    this.battleData = data;
    this.phase = 'intro';
    this.busy = false;
    this.correctThisBattle = 0;
    this.answeredChars = new Set();
  }

  create(): void {
    const { width, height } = view;
    this.def = characterSystem.klass;
    const type = getSlimeType(this.battleData.typeKey);
    const level = Math.max(1, this.battleData.level);
    this.enemyMaxHp = type.hp + (level - 1) * 22;
    this.enemyHp = this.enemyMaxHp;
    this.enemyAtk = type.atk + (level - 1) * 2;
    this.enemyDef = 2 + level * 2;
    this.enemyName = `${type.name} Lv.${level}`;
    this.rewardExp = type.exp + level * 6;
    this.rewardGold = type.gold + level * 4;
    this.quizEngine = new QuizEngine(KanjiDatabase.instance);
    this.quizH = Phaser.Math.Clamp(height * 0.36, 286, 372);
    this.quizTop = height - this.quizH;

    const p = characterSystem.player;
    p.hp = Math.max(1, p.hp);
    characterSystem.addBattle();

    this.cameras.main.setBackgroundColor('#05070f');
    // Fixed camera anchored for DPR rendering: CSS coordinates land on their CSS
    // screen position while the canvas renders at device pixel density.
    applyRetinaCamera(this);
    this.buildBackground(width, height);
    this.buildArena(width, height);
    this.buildSprites(width, height);
    this.buildHud(width, height);
    this.buildQuizFrame(width, height);

    this.content = this.add.container(0, 0).setDepth(210);
    this.feedback = this.add
      .text(width / 2, this.groundY - 200, '', {
        ...tx(28, '#ffffff', true),
        backgroundColor: '#050a18cc',
        padding: { x: 18, y: 8 },
      })
      .setOrigin(0.5)
      .setDepth(300)
      .setAlpha(0);

    this.bindHotkeys();
    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
      this.tweens.killAll();
    });

    this.cameras.main.fadeIn(320, 4, 6, 16);
    this.intro();
  }

  // ------------------------------------------------------------- background
  private buildBackground(width: number, height: number): void {
    const sky = this.add.graphics().setDepth(-100);
    const steps = 28;
    for (let i = 0; i < steps; i++) {
      const c = Phaser.Display.Color.Interpolate.ColorWithColor(
        Phaser.Display.Color.ValueToColor(0x120b2e),
        Phaser.Display.Color.ValueToColor(0x2b3f6b),
        steps - 1,
        i,
      );
      sky.fillStyle(Phaser.Display.Color.GetColor(c.r, c.g, c.b), 1);
      sky.fillRect(0, (height / steps) * i, width, height / steps + 1);
    }

    // moon
    this.add.circle(width * 0.5, height * 0.14, 46, 0xfff3cf, 0.92).setDepth(-98);

    // distant shrine pillars
    const pillars = this.add.graphics().setDepth(-90);
    pillars.fillStyle(0x1b1436, 0.95);
    for (let i = 0; i < 9; i++) {
      const x = 40 + i * (width / 8);
      pillars.fillRect(x, height * 0.2, 26, height * 0.5);
      pillars.fillRect(x - 10, height * 0.2, 46, 14);
    }

    // floating kanji runes
    const chars = KanjiDatabase.instance.chars.length
      ? KanjiDatabase.instance.chars
      : ['食', '水', '火', '木', '日', '月', '山', '川', '人', '口'];
    chars.slice(0, 8).forEach((ch, i) => {
      const t = this.add
        .text((width / 9) * (i + 1) + Phaser.Math.Between(-12, 12), Phaser.Math.Between(Math.round(height * 0.12), Math.round(height * 0.42)), ch, tx(26, '#8ea6ff'))
        .setAlpha(0.16)
        .setDepth(-80);
      this.tweens.add({
        targets: t,
        y: t.y - Phaser.Math.Between(16, 42),
        alpha: { from: 0.08, to: 0.22 },
        duration: Phaser.Math.Between(2200, 3600),
        yoyo: true,
        repeat: -1,
        delay: i * 130,
        ease: 'Sine.easeInOut',
      });
    });
  }

  private buildArena(width: number, height: number): void {
    void height;
    const arenaTop = this.quizTop - 24;
    const floor = this.add.graphics().setDepth(-20);
    floor.fillStyle(0x0b1430, 1);
    floor.fillRect(0, arenaTop, width, this.quizTop - arenaTop + 4);
    floor.fillStyle(0x0a1128, 1);
    floor.fillEllipse(width / 2, this.quizTop, width * 0.9, 70);
    floor.fillStyle(0x1d2b55, 0.55);
    floor.fillEllipse(width / 2, this.quizTop - 6, width * 0.62, 42);
    floor.lineStyle(2, 0x6a7dff, 0.35);
    floor.strokeEllipse(width / 2, this.quizTop - 6, width * 0.62, 42);
    void arenaTop;
  }

  private buildSprites(width: number, height: number): void {
    void height;
    const narrow = width < 620;
    this.playerX = width * (narrow ? 0.24 : 0.27);
    this.enemyX = width * (narrow ? 0.76 : 0.74);
    this.groundY = this.quizTop - 6;

    const shadowA = this.add.ellipse(this.playerX, this.groundY + 2, 96, 22, 0x000000, 0.4).setDepth(45);
    const shadowB = this.add.ellipse(this.enemyX, this.groundY + 2, 110, 24, 0x000000, 0.4).setDepth(45);
    void shadowA;
    void shadowB;

    const ts = textureScale();
    this.playerSprite = this.add
      .sprite(this.playerX, this.groundY, `hero-${this.def.id}`)
      .setOrigin(0.5, 1)
      .setScale((narrow ? 1.45 : 1.75) * ts)
      .setDepth(60);
    this.enemySprite = this.add
      .sprite(this.enemyX, this.groundY, `slime-${this.battleData.typeKey}`)
      .setOrigin(0.5, 1)
      .setScale((narrow ? 1.6 : 1.95) * ts)
      .setDepth(58);

    this.tweens.add({
      targets: this.playerSprite,
      y: this.groundY - 6,
      duration: 1300,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    this.tweens.add({
      targets: this.enemySprite,
      scaleY: this.enemySprite.scaleY * 0.94,
      scaleX: this.enemySprite.scaleX * 1.05,
      duration: 900,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  // ------------------------------------------------------------------- HUD
  private buildHud(width: number, height: number): void {
    void height;
    const narrow = width < 620;
    const p = characterSystem.player;

    const panelW = narrow ? width - 28 : Math.min(370, width * 0.36);
    const panelH = 102;
    const panel = this.add.container(14, 14).setDepth(200);
    const frame = this.add.graphics();
    drawPanel(frame, panelW, panelH, { radius: 16, fill: 0x111a36, border: PALETTE.border, alpha: 0.95 });
    panel.add(frame);

    panel.add(this.add.circle(32, 34, 20, this.def.color).setStrokeStyle(2, 0xffffff, 0.35));
    panel.add(this.add.text(32, 34, this.def.emoji, tx(18)).setOrigin(0.5));
    panel.add(this.add.text(60, 12, `${this.def.name}`, tx(15, '#ffffff', true)));
    panel.add(this.add.text(panelW - 14, 14, `Lv.${p.level}`, tx(12, PALETTE.goldText, true)).setOrigin(1, 0));
    panel.add(this.add.text(60, 30, '학습 전투', tx(9, PALETTE.textFaint)));

    this.hpMeter = new BarMeter(this, panel, 60, 46, panelW - 74, 13, PALETTE.green, 9);
    this.mpMeter = new BarMeter(this, panel, 60, 64, panelW - 74, 11, PALETTE.blue, 9);
    this.gaugeMeter = new BarMeter(this, panel, 60, 82, panelW - 74, 9, PALETTE.gold, 8);

    // Enemy panel
    const ew = narrow ? width - 28 : Math.min(310, width * 0.3);
    const ex = narrow ? 14 : width - 14 - ew;
    const ey = narrow ? 124 : 14;
    const enemyPanel = this.add.container(ex, ey).setDepth(200);
    const eframe = this.add.graphics();
    drawPanel(eframe, ew, 72, { radius: 14, fill: 0x1a1430, border: 0x6b3d63, alpha: 0.95 });
    enemyPanel.add(eframe);
    enemyPanel.add(this.add.text(14, 10, this.enemyName, tx(14, '#ffd8e2', true)));
    enemyPanel.add(
      this.add.text(ew - 14, 12, `ATK ${this.enemyAtk}`, tx(9, '#c99bb4')).setOrigin(1, 0),
    );
    this.enemyMeter = new BarMeter(this, enemyPanel, 14, 38, ew - 28, 14, 0xe0576e, 9);

    this.comboText = this.add
      .text(width / 2, narrow ? 210 : 128, '', tx(narrow ? 20 : 24, '#ffe066', true))
      .setOrigin(0.5)
      .setDepth(220)
      
      .setAlpha(0);

    this.gaugeHint = this.add
      .text(width / 2, narrow ? 236 : 158, '', tx(10, '#ffe9a8'))
      .setOrigin(0.5)
      .setDepth(220)
      
      .setAlpha(0);

    this.refreshHud();
  }

  private refreshHud(): void {
    const p = characterSystem.player;
    this.hpMeter?.set(p.maxHp > 0 ? p.hp / p.maxHp : 0, `HP ${Math.round(p.hp)}/${p.maxHp}`);
    this.hpMeter?.setColor(p.hp / p.maxHp < 0.3 ? PALETTE.red : PALETTE.green);
    this.mpMeter?.set(p.maxMp > 0 ? p.mp / p.maxMp : 0, `MP ${Math.round(p.mp)}/${p.maxMp}`);
    this.gaugeMeter?.set(p.gauge / 100, p.gauge >= 100 ? '필살기 준비!' : `필살 ${Math.round(p.gauge)}%`);
    this.enemyMeter?.set(this.enemyHp / this.enemyMaxHp, `HP ${Math.max(0, Math.round(this.enemyHp))}/${this.enemyMaxHp}`);
    if (this.comboText) {
      if (p.combo >= 2) {
        this.comboText.setText(`COMBO x${p.combo}`).setAlpha(1);
      } else {
        this.comboText.setAlpha(0);
      }
    }
    if (this.gaugeHint) {
      this.gaugeHint.setText(p.gauge >= 100 ? '🔥 필살기를 사용할 수 있습니다!' : '');
      this.gaugeHint.setAlpha(p.gauge >= 100 ? 1 : 0);
    }
  }

  private buildQuizFrame(width: number, height: number): void {
    void height;
    const bg = this.add.graphics().setDepth(180);
    bg.fillStyle(0x0a1026, 0.97);
    bg.fillRect(0, this.quizTop, width, this.quizH);
    bg.fillStyle(0x101a3a, 1);
    bg.fillRect(0, this.quizTop, width, 44);
    bg.fillStyle(PALETTE.gold, 0.85);
    bg.fillRect(0, this.quizTop, width, 2);
  }

  // ----------------------------------------------------------------- intro
  private intro(): void {
    const { width } = view;
    const name = this.add
      .text(width / 2, this.groundY - 168, this.enemyName, tx(26, '#ffd8e2', true))
      .setOrigin(0.5)
      .setDepth(300)
      .setAlpha(0);
    const sub = this.add
      .text(width / 2, this.groundY - 132, '한자 배틀 시작!', tx(15, '#ffe9a8', true))
      .setOrigin(0.5)
      .setDepth(300)
      .setAlpha(0);
    this.tweens.add({ targets: [name, sub], alpha: 1, y: '-=14', duration: 320, ease: 'Cubic.easeOut' });
    this.tweens.add({
      targets: [name, sub],
      alpha: 0,
      delay: 1200,
      duration: 300,
      onComplete: () => {
        name.destroy();
        sub.destroy();
        this.startQuiz();
      },
    });
    this.enemySprite.setAlpha(0);
    this.tweens.add({ targets: this.enemySprite, alpha: 1, duration: 400 });
  }

  // ------------------------------------------------------------- quiz flow
  private startQuiz(): void {
    this.phase = 'quiz';
    this.busy = false;
    characterSystem.restoreMp(5);
    this.quiz = this.quizEngine.generate(characterSystem.data?.mastery ?? {});
    this.refreshHud();
    this.renderQuiz();
  }

  private renderQuiz(): void {
    this.content.removeAll(true);
    const W = view.width;
    const H = view.height;
    const narrow = W < 720;
    const pad = narrow ? 14 : 20;
    const top = this.quizTop;
    const isSingleChar = this.quiz.prompt.length === 1;
    const options = this.quiz.options;
    const gap = narrow ? 9 : 12;

    this.content.add(
      this.add.text(pad, top + 12, `📖 ${this.quizEngine.typeLabel[this.quiz.type]}`, tx(11, '#ffe9a8', true)),
    );
    this.content.add(
      this.add
        .text(W - pad, top + 13, `정답을 맞히면 공격 기회 · 콤보 x${characterSystem.player.combo}`, tx(9.5, PALETTE.textDim))
        .setOrigin(1, 0),
    );

    if (!narrow) {
      // Left: question. Right: 2x2 answer grid, vertically centred.
      const colW = Math.min(360, W * 0.32);
      this.content.add(this.add.text(pad, top + 52, this.quiz.sub, tx(13, '#c9d6ff')));
      this.content.add(
        this.add
          .text(pad + colW / 2, top + 108, this.quiz.prompt, tx(isSingleChar ? 60 : 42, '#ffffff', true))
          .setOrigin(0.5),
      );
      const wordHint = this.quiz.word
        ? `${this.quiz.word} · ${this.quiz.type === 'word-reading' ? '읽기' : '뜻'}`
        : `${this.quiz.char} 한자`;
      this.content.add(
        this.add.text(pad + colW / 2, top + 152, wordHint, tx(11, PALETTE.textFaint)).setOrigin(0.5),
      );
      this.content.add(
        this.add
          .text(pad + colW / 2, top + this.quizH - 34, '정답을 맞히면 스킬로 공격합니다', tx(10, PALETTE.textFaint))
          .setOrigin(0.5),
      );

      const areaX = pad + colW + 20;
      const areaW = W - areaX - pad;
      const bw = (areaW - gap) / 2;
      const areaH = this.quizH - 56;
      const bh = Math.min(80, (areaH - gap) / 2);
      const gridH = bh * 2 + gap;
      const gridTop = top + 40 + (areaH - gridH) / 2;
      options.forEach((opt, i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const btn = new UiButton(this, areaX + col * (bw + gap) + bw / 2, gridTop + row * (bh + gap) + bh / 2, {
          width: bw,
          height: bh,
          label: `${i + 1}. ${opt}`,
          fontSize: 17,
          variant: 'ghost',
          radius: 12,
          onClick: () => this.pickOption(i),
        });
        this.content.add(btn);
      });
    } else {
      this.content.add(this.add.text(pad, top + 34, this.quiz.sub, tx(12, '#c9d6ff')));
      this.content.add(
        this.add
          .text(pad + 4, top + 56, this.quiz.prompt, tx(isSingleChar ? 46 : 32, '#ffffff', true))
          .setOrigin(0, 0),
      );

      const bw = (W - pad * 2 - gap) / 2;
      const optTop = top + 108;
      const avail = H - 12 - optTop - gap;
      const bh = Math.min(84, avail / 2);
      options.forEach((opt, i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const btn = new UiButton(this, pad + col * (bw + gap) + bw / 2, optTop + row * (bh + gap) + bh / 2, {
          width: bw,
          height: bh,
          label: `${i + 1}. ${opt}`,
          fontSize: 16,
          variant: 'ghost',
          radius: 12,
          onClick: () => this.pickOption(i),
        });
        this.content.add(btn);
      });
    }
  }

  private pickOption(index: number): void {
    if (this.phase !== 'quiz' || this.busy) return;
    this.busy = true;
    const chosen = this.quiz.options[index];
    const correct = chosen === this.quiz.answer;
    const buttons = this.content.list.filter((c): c is UiButton => c instanceof UiButton);
    const correctIndex = this.quiz.options.indexOf(this.quiz.answer);
    if (buttons[correctIndex]) buttons[correctIndex].setSelected(true);
    if (buttons[index] && !correct) buttons[index].setSelected(true);

    if (correct) {
      this.answeredChars.add(this.quiz.kanjiId);
      this.correctThisBattle += 1;
      characterSystem.recordAnswer(true);
      characterSystem.bumpCombo(true);
      characterSystem.addMastery(this.quiz.kanjiId, 14);
      characterSystem.addGauge(25);
      this.refreshHud();
      this.showFeedback('정답! 공격 기회!', '#7cf0c8');
      this.flashAnswer(true);
      this.time.delayedCall(620, () => this.showSkillMenu());
    } else {
      characterSystem.recordAnswer(false);
      characterSystem.bumpCombo(false);
      characterSystem.addReview(this.quiz.kanjiId, this.quiz.word ?? this.quiz.prompt);
      this.refreshHud();
      this.showFeedback(`오답…  정답은 「${this.quiz.answer}」`, '#ff9b9b');
      this.flashAnswer(false);
      this.time.delayedCall(1000, () => this.enemyCounterAttack());
    }
  }

  private flashAnswer(correct: boolean): void {
    const flash = this.add
      .rectangle(view.width / 2, this.groundY - 130, 260, 90, correct ? 0x1f9d55 : 0xb91c1c, 0.0)
      .setDepth(250);
    this.tweens.add({
      targets: flash,
      alpha: 0.25,
      duration: 120,
      yoyo: true,
      onComplete: () => flash.destroy(),
    });
  }

  // ------------------------------------------------------------ skill menu
  private showSkillMenu(): void {
    this.phase = 'skill';
    this.busy = false;
    this.content.removeAll(true);
    const W = view.width;
    const narrow = W < 720;
    const pad = narrow ? 14 : 18;
    const top = this.quizTop;
    const p = characterSystem.player;

    this.content.add(this.add.text(pad, top + 12, '⚔️ 공격 기회!', tx(narrow ? 16 : 18, '#ffe9a8', true)));
    this.skillBonusLabel = `콤보 x${p.combo} · 숙련 보너스 +${Math.round(characterSystem.masteryOf(this.quiz.kanjiId) / 5)}%`;
    this.content.add(
      this.add
        .text(W - pad, top + 14, this.skillBonusLabel, tx(10, '#c9d6ff'))
        .setOrigin(1, 0),
    );

    const options: SkillOption[] = [
      {
        key: 'basic',
        label: '⚔️ 기본 공격',
        detail: `MP 5 · 1.0x`,
        power: 1.0,
        mp: 5,
        kind: 'basic',
        enabled: p.mp >= 5,
        reason: 'MP 부족',
      },
      {
        key: 'heavy',
        label: '💥 강공격',
        detail: `MP 15 · 1.9x`,
        power: 1.9,
        mp: 15,
        kind: 'heavy',
        enabled: p.mp >= 15,
        reason: 'MP 부족',
      },
      {
        key: 'class',
        label: `${this.def.skill.emoji} ${this.def.skill.name}`,
        detail: `MP ${this.def.skill.mp} · ${this.def.skill.power.toFixed(1)}x`,
        power: this.def.skill.power,
        mp: this.def.skill.mp,
        kind: 'class',
        enabled: p.mp >= this.def.skill.mp,
        reason: 'MP 부족',
      },
      {
        key: 'ultimate',
        label: '🔥 필살기',
        detail: '게이지 100% · 3.2x',
        power: 3.2,
        mp: 0,
        kind: 'ultimate',
        enabled: p.gauge >= 100,
        reason: `게이지 ${Math.round(p.gauge)}%`,
      },
    ];

    const areaTop = top + 44;
    const areaH = this.quizH - 56;
    const wide = W >= 900;
    const cols = wide ? 4 : 2;
    const gap = narrow ? 9 : 12;
    const bw = wide ? (W - pad * 2 - gap * 3) / 4 : (W - pad * 2 - gap) / 2;
    const rows = Math.ceil(options.length / cols);
    const bh = Math.min(wide ? 118 : 88, (areaH - gap * (rows - 1)) / rows);
    const gridH = bh * rows + gap * (rows - 1);
    const gridTop = areaTop + (areaH - gridH) / 2;

    options.forEach((opt, i) => {
      const col = wide ? i : i % 2;
      const row = wide ? 0 : Math.floor(i / 2);
      const x = pad + bw / 2 + col * (bw + gap);
      const y = gridTop + row * (bh + gap) + bh / 2;
      const sub = opt.enabled ? opt.detail : opt.reason ?? opt.detail;
      const btn = new UiButton(this, x, y, {
        width: bw,
        height: bh,
        label: `${opt.label}\n${sub}`,
        fontSize: narrow ? 13 : 15,
        variant: opt.kind === 'ultimate' ? 'gold' : 'ghost',
        accent: opt.kind === 'class' ? this.def.color : undefined,
        enabled: opt.enabled,
        radius: 12,
        onClick: () => this.useSkill(opt),
      });
      this.content.add(btn);
    });

    this.showFeedback('스킬을 선택하세요', '#c9d6ff', 900);
    if (this.wantsKeyboard()) {
      this.content.add(
        this.add
          .text(W / 2, view.height - 14, '1~4 키로도 선택할 수 있습니다', tx(9, PALETTE.textFaint))
          .setOrigin(0.5, 1),
      );
    }
  }

  private useSkill(skill: SkillOption): void {
    if (this.phase !== 'skill' || this.busy) return;
    if (!skill.enabled) return;
    const p = characterSystem.player;

    if (skill.kind === 'ultimate') {
      if (!characterSystem.spendGauge()) {
        this.showFeedback('게이지가 부족합니다', '#ff9b9b', 800);
        return;
      }
    } else if (!characterSystem.useMp(skill.mp)) {
      this.showFeedback('MP가 부족합니다', '#ff9b9b', 800);
      return;
    }

    this.busy = true;
    this.phase = 'anim';
    this.content.removeAll(true);
    this.refreshHud();

    // Class skill extras
    if (skill.kind === 'class') {
      if (this.def.skill.kind === 'heal') {
        const healed = Math.round(p.maxHp * 0.25);
        characterSystem.healHp(healed);
        this.floatText(this.playerSprite.x, this.playerSprite.y - 90, `+${healed} HP`, '#7cf0c8', 24);
        this.refreshHud();
      }
      if (this.def.skill.kind === 'summon') {
        characterSystem.addGauge(15);
        this.refreshHud();
      }
    }

    this.performAttack(skill);
  }

  private performAttack(skill: SkillOption): void {
    const p = characterSystem.player;
    const mastery = characterSystem.masteryOf(this.quiz.kanjiId);
    const comboMult = 1 + Math.min(0.6, Math.max(0, p.combo - 1) * 0.1);
    const masteryMult = 1 + mastery / 500;
    let critChance = p.crit + 0.05;
    if (skill.kind === 'class') {
      if (this.def.skill.kind === 'pierce') critChance += 0.4;
      if (this.def.skill.kind === 'crit') critChance += 0.35;
    }
    const isCrit = Math.random() < critChance;
    const critMult = isCrit ? 1.6 : 1;
    const variance = 0.92 + Math.random() * 0.16;
    const defenseFactor = this.def.skill.kind === 'burst' && skill.kind === 'class' ? 1 : 1 - Math.min(0.3, this.enemyDef / 90);
    let dmg = p.atk * skill.power * comboMult * masteryMult * critMult * variance * defenseFactor;
    if (skill.kind === 'class' && this.def.skill.kind === 'burst') dmg *= 1.08;
    const damage = Math.max(1, Math.round(dmg));

    const label =
      skill.kind === 'ultimate' ? '🔥 필살기!' : skill.kind === 'heavy' ? '💥 강공격!' : skill.label;
    this.showFeedback(label, skill.kind === 'ultimate' ? '#ffd166' : '#ffffff', 900);

    this.tweens.add({
      targets: this.playerSprite,
      x: this.playerX + (this.enemyX - this.playerX) * 0.62,
      duration: 190,
      ease: 'Cubic.easeIn',
      yoyo: true,
      hold: 110,
      onYoyo: () => {
        this.impact(damage, isCrit);
        if (skill.kind === 'class' && (this.def.skill.kind === 'multi' || this.def.skill.kind === 'summon')) {
          this.time.delayedCall(170, () => {
            const extra = Math.max(1, Math.round(damage * 0.45));
            this.enemyHp = Math.max(0, this.enemyHp - extra);
            this.refreshHud();
            this.floatText(this.enemySprite.x + 26, this.enemySprite.y - 66, `-${extra}`, '#9fd8ff', 22);
            this.enemySprite.setTint(0xd8f0ff);
            this.time.delayedCall(120, () => this.enemySprite.clearTint());
            if (this.enemyHp <= 0) this.finishVictory();
          });
        }
      },
      onComplete: () => {
        this.playerSprite.x = this.playerX;
        this.cameras.main.shake(160, 0.004);
        this.enemySprite.setTint(0xff8888);
        this.time.delayedCall(110, () => this.enemySprite.clearTint());
        this.tweens.add({
          targets: this.enemySprite,
          x: this.enemySprite.x + 16,
          duration: 90,
          yoyo: true,
          onComplete: () => {
            this.enemySprite.x = this.enemyX;
            if (this.enemyHp > 0) {
              this.time.delayedCall(520, () => this.startQuiz());
            }
          },
        });
      },
    });
  }

  private impact(damage: number, crit: boolean): void {
    this.enemyHp = Math.max(0, this.enemyHp - damage);
    this.refreshHud();
    const slash = this.add
      .image(this.enemySprite.x - 24, this.enemySprite.y - 62, 'slash')
      .setDepth(150)
      .setScale(1.1 * textureScale())
      .setAngle(-8);
    this.tweens.add({
      targets: slash,
      alpha: 0,
      scale: 1.7 * textureScale(),
      duration: 260,
      onComplete: () => slash.destroy(),
    });
    for (let i = 0; i < 8; i++) {
      const spark = this.add
        .image(this.enemySprite.x, this.enemySprite.y - 60, 'spark')
        .setDepth(160)
        .setScale(0.6 * textureScale());
      this.tweens.add({
        targets: spark,
        x: spark.x + Phaser.Math.Between(-70, 70),
        y: spark.y + Phaser.Math.Between(-60, 20),
        alpha: 0,
        scale: 0.2 * textureScale(),
        duration: 420,
        onComplete: () => spark.destroy(),
      });
    }
    this.floatText(this.enemySprite.x, this.enemySprite.y - 96, `-${damage}`, crit ? '#ffd166' : '#ffffff', crit ? 36 : 30);
    if (crit) this.floatText(this.enemySprite.x + 46, this.enemySprite.y - 128, 'CRIT!', '#ff9b6b', 20);
    if (this.enemyHp <= 0) {
      this.time.delayedCall(420, () => this.finishVictory());
    }
  }

  private enemyCounterAttack(): void {
    if (this.phase === 'result') return;
    this.phase = 'anim';
    const damage = Math.max(1, Math.round(this.enemyAtk * (0.9 + Math.random() * 0.3)));
    this.showFeedback('슬라임의 반격!', '#ff9b9b', 900);
    this.tweens.add({
      targets: this.enemySprite,
      x: this.enemyX - (this.enemyX - this.playerX) * 0.55,
      duration: 180,
      ease: 'Cubic.easeIn',
      yoyo: true,
      hold: 100,
      onYoyo: () => {
        characterSystem.damage(damage);
        this.refreshHud();
        this.cameras.main.shake(220, 0.008);
        this.playerSprite.setTint(0xff8888);
        this.time.delayedCall(140, () => this.playerSprite.clearTint());
        this.floatText(this.playerSprite.x, this.playerSprite.y - 96, `-${damage}`, '#ff7b7b', 30);
        this.cameras.main.flash(120, 120, 0, 0);
      },
      onComplete: () => {
        this.enemySprite.x = this.enemyX;
        if (characterSystem.player.hp <= 0) {
          this.time.delayedCall(400, () => this.showResult(false));
        } else {
          this.time.delayedCall(450, () => this.startQuiz());
        }
      },
    });
  }

  // --------------------------------------------------------------- results
  private finishVictory(): void {
    if (this.phase === 'result') return;
    this.phase = 'result';
    this.busy = true;
    this.content.removeAll(true);
    characterSystem.markDefeated(this.battleData.slimeId);
    characterSystem.gainExp(this.rewardExp);
    characterSystem.gainGold(this.rewardGold);
    characterSystem.addGauge(10);
    SaveSystem.save(characterSystem.data);
    this.refreshHud();

    this.tweens.killTweensOf(this.enemySprite);
    this.tweens.add({
      targets: this.enemySprite,
      alpha: 0,
      scaleY: 0.2 * textureScale(),
      scaleX: 1.4 * textureScale(),
      y: this.groundY,
      duration: 520,
      ease: 'Cubic.easeIn',
    });
    for (let i = 0; i < 12; i++) {
      const spark = this.add
        .image(this.enemySprite.x, this.enemySprite.y - 40, 'spark')
        .setDepth(160)
        .setScale(textureScale())
        .setTint(0x9dffcf);
      this.tweens.add({
        targets: spark,
        x: spark.x + Phaser.Math.Between(-90, 90),
        y: spark.y + Phaser.Math.Between(-90, 10),
        alpha: 0,
        duration: 700,
        onComplete: () => spark.destroy(),
      });
    }
    this.time.delayedCall(520, () => this.showResult(true));
  }

  private showResult(victory: boolean): void {
    this.phase = 'result';
    const { width, height } = view;
    const narrow = width < 620;
    const panelW = Math.min(width - 24, 440);
    const panelH = narrow ? 388 : 372;

    if (!victory) {
      const p = characterSystem.player;
      p.hp = Math.round(p.maxHp * 0.4);
      p.combo = 0;
      SaveSystem.save(characterSystem.data);
    }

    const root = this.add.container(0, 0).setDepth(500).setAlpha(0);
    root.add(this.add.rectangle(width / 2, height / 2, width, height, 0x03050e, 0.82).setInteractive());
    const panel = this.add.container(width / 2, height / 2);
    const frame = this.add.graphics();
    drawPanel(frame, panelW, panelH, {
      radius: 22,
      fill: victory ? 0x14243c : 0x2a1420,
      border: victory ? PALETTE.gold : 0x8a3a4a,
      alpha: 0.99,
    });
    frame.setPosition(-panelW / 2, -panelH / 2);
    panel.add(frame);

    const title = victory ? '🏆 승리!' : '💀 패배…';
    panel.add(
      this.add
        .text(0, -panelH / 2 + 34, title, tx(narrow ? 30 : 36, victory ? '#ffe9a8' : '#ffb4b4', true))
        .setOrigin(0.5),
    );
    panel.add(
      this.add
        .text(0, -panelH / 2 + 74, victory ? `${this.enemyName}을(를) 물리쳤습니다` : '슬라임에게 밀려났습니다', tx(12, PALETTE.textDim))
        .setOrigin(0.5),
    );

    const lineY = -panelH / 2 + 108;
    if (victory) {
      const stats: [string, string][] = [
        ['획득 EXP', `+${this.rewardExp}`],
        ['획득 골드', `+${this.rewardGold}`],
        ['정답 수', `${this.correctThisBattle}문제`],
        ['최고 콤보', `x${characterSystem.player.bestCombo}`],
      ];
      stats.forEach(([label, value], i) => {
        const y = lineY + i * 34;
        const rowG = this.add.graphics();
        rowG.fillStyle(0x1c2b4a, i % 2 === 0 ? 0.8 : 0.4);
        rowG.fillRoundedRect(-panelW / 2 + 26, y, panelW - 52, 30, 8);
        panel.add(rowG);
        panel.add(this.add.text(-panelW / 2 + 40, y + 15, label, tx(12, '#c9d6ff')).setOrigin(0, 0.5));
        panel.add(
          this.add.text(panelW / 2 - 40, y + 15, value, tx(13, '#ffe9a8', true)).setOrigin(1, 0.5),
        );
      });
      const learned = [...this.answeredChars].length;
      panel.add(
        this.add
          .text(0, lineY + 148, `한자 숙련도 +14 · ${learned}자 학습`, tx(10.5, '#9fd8ff'))
          .setOrigin(0.5),
      );
    } else {
      panel.add(
        this.add
          .text(0, lineY + 20, `복습 목록에 한자가 추가되었습니다.\nHP 40%로 회복되어 마을로 돌아갑니다.`, {
            ...tx(12, '#ffd0d0'),
            align: 'center',
            lineSpacing: 6,
          })
          .setOrigin(0.5, 0),
      );
      panel.add(
        this.add
          .text(0, lineY + 100, `복습 ${characterSystem.data?.review.length ?? 0}자`, tx(11, '#ffe9a8'))
          .setOrigin(0.5),
      );
    }

    const btn = new UiButton(this, 0, panelH / 2 - 48, {
      width: narrow ? 220 : 260,
      height: 54,
      label: victory ? '필드로 돌아가기' : '마을로 돌아가기',
      fontSize: 16,
      variant: 'gold',
      onClick: () => {
        this.cameras.main.fadeOut(280, 4, 6, 16);
        this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
          if (victory) this.scene.start('FieldScene', { fromBattle: true });
          else this.scene.start('VillageScene', { fromBattle: false });
        });
      },
    });
    panel.add(btn);
    root.add(panel);
    this.tweens.add({ targets: root, alpha: 1, duration: 260 });
    btn.pulse();
  }

  // ---------------------------------------------------------------- helpers
  private showFeedback(message: string, color: string, hold = 900): void {
    this.feedback.setText(message).setColor(color).setAlpha(0).setScale(0.9);
    this.tweens.killTweensOf(this.feedback);
    this.tweens.add({
      targets: this.feedback,
      alpha: 1,
      scale: 1,
      duration: 140,
      yoyo: true,
      hold,
      onComplete: () => this.feedback.setAlpha(0),
    });
  }

  private floatText(x: number, y: number, text: string, color: string, size: number): void {
    const t = this.add
      .text(x, y, text, {
        fontFamily: FONT_FAMILY,
        fontSize: `${size}px`,
        color,
        fontStyle: 'bold',
        stroke: '#000000',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(320);
    this.tweens.add({
      targets: t,
      y: y - 54,
      alpha: 0,
      duration: 900,
      ease: 'Cubic.easeOut',
      onComplete: () => t.destroy(),
    });
  }

  private wantsKeyboard(): boolean {
    return !this.sys.game.device.input.touch;
  }

  private bindHotkeys(): void {
    const keyboard = this.input.keyboard;
    if (!keyboard) return;
    const map: [string, number][] = [
      ['keydown-ONE', 0],
      ['keydown-TWO', 1],
      ['keydown-THREE', 2],
      ['keydown-FOUR', 3],
    ];
    for (const [event, index] of map) {
      keyboard.on(event, () => this.handleHotkey(index));
    }
  }

  private handleHotkey(index: number): void {
    if (this.phase === 'quiz') {
      this.pickOption(index);
      return;
    }
    if (this.phase === 'skill') {
      const buttons = this.content.list.filter((c): c is UiButton => c instanceof UiButton);
      buttons[index]?.trigger();
    }
  }

  private onResize(): void {
    if (this.phase === 'result') return;
    this.scene.restart(this.battleData);
  }
}
