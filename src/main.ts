import Phaser from 'phaser';
import { MenuScene } from './scenes/MenuScene';
import { ShopScene } from './scenes/ShopScene';
import { RecipesScene } from './scenes/RecipesScene';
import { IndexScene } from './scenes/IndexScene';
import { BattleScene } from './scenes/BattleScene';
import { EndScene } from './scenes/EndScene';
import { C, H, W } from './ui/theme';
import { initGhostStore } from './game/ghostStore';
import { loadItemArt } from './ui/artTextures';
import { loadChampionArt } from './ui/championView';
import { installFrameRate } from './ui/frameRate';
import { installSingleTouch } from './ui/singleTouch';

installSingleTouch();

// Load other players' recorded runs (async PvP) in the background; bots fill in until then.
void initGhostStore();

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: C.bg,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH, width: W, height: H },
  resolution: Math.min(window.devicePixelRatio || 1, 2),
  scene: [MenuScene, ShopScene, RecipesScene, IndexScene, BattleScene, EndScene],
  // Two touches are tracked so a second-finger tap can rotate a dragged item; ui/singleTouch.ts
  // keeps the second finger away from everything else (one interaction at a time).
  input: { activePointers: 2 },
  // Capped (and paused on still screens) to keep phones cool; see ui/frameRate.ts.
  fps: { limit: 30 },
} as Phaser.Types.Core.GameConfig);
installFrameRate(game);

// Placeholder item art (SVG -> textures); items show their emoji until it is ready.
loadItemArt(game);
// Placeholder champion portraits, same approach.
loadChampionArt(game);
