import Phaser from 'phaser';
import './style.css';
import { BootScene } from './game/scenes/BootScene';
import { VillageScene } from './game/scenes/VillageScene';
import { FieldScene } from './game/scenes/FieldScene';
import { BattleScene } from './game/scenes/BattleScene';
import { characterSystem } from './systems/CharacterSystem';

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game-root',
  backgroundColor: '#070a18',
  scale: {
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: window.innerWidth,
    height: window.innerHeight,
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
(window as unknown as Record<string, unknown>).kotobaQuest = { game, characterSystem };

window.addEventListener('orientationchange', () => {
  window.setTimeout(() => game.scale.refresh(), 220);
});
