import Phaser from 'phaser';
import './style.css';
import { BootScene } from './game/scenes/BootScene';
import { VillageScene } from './game/scenes/VillageScene';
import { FieldScene } from './game/scenes/FieldScene';
import { BattleScene } from './game/scenes/BattleScene';
import { characterSystem } from './systems/CharacterSystem';
import { enableHiDpiText, pixelHeight, pixelWidth, syncView, view } from './render/retina';

syncView();
enableHiDpiText();

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game-root',
  backgroundColor: '#070a18',
  // The canvas backing store is css * DPR physical pixels and `zoom: 1 / DPR`
  // keeps its CSS size equal to the viewport, so the page sees a normal
  // full-screen canvas while the GPU draws at the device's real pixel density.
  scale: {
    mode: Phaser.Scale.NONE,
    autoCenter: Phaser.Scale.NO_CENTER,
    width: pixelWidth(),
    height: pixelHeight(),
    zoom: 1 / view.dpr,
  },
  physics: {
    default: 'arcade',
    arcade: {
      gravity: { x: 0, y: 1500 },
      debug: false,
    },
  },
  render: {
    antialias: true,
    roundPixels: true,
  },
  input: {
    activePointers: 3,
  },
  scene: [BootScene, VillageScene, FieldScene, BattleScene],
};

const game = new Phaser.Game(config);

// Handy for automated smoke tests / debugging in the browser console.
(window as unknown as Record<string, unknown>).kotobaQuest = { game, characterSystem, view };

let resizeTimer = 0;

/** Re-sizes the canvas (and its DPR zoom) to the current viewport. */
function resizeToViewport(): void {
  const before = { w: view.width, h: view.height, dpr: view.dpr };
  syncView();
  game.scale.setZoom(1 / view.dpr);
  const w = pixelWidth();
  const h = pixelHeight();
  if (game.scale.gameSize.width !== w || game.scale.gameSize.height !== h) {
    // resize() emits Phaser's RESIZE event, so cameras and scenes follow.
    game.scale.resize(w, h);
  }
  if (before.dpr !== view.dpr) {
    // Text was rasterised at the previous DPR; restart so it re-renders sharp.
    game.scene.getScenes(false).forEach((scene) => {
      if (scene.scene.isActive()) scene.scene.restart();
    });
  }
}

window.addEventListener('resize', () => {
  window.clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(resizeToViewport, 140);
});

window.addEventListener('orientationchange', () => {
  window.setTimeout(() => {
    resizeToViewport();
    game.scale.refresh();
  }, 260);
});
