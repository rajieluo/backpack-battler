import Phaser from 'phaser';
import { CHAMPIONS } from '../data';
import { CHAMPION_ART, championSvg } from '../art/championArt';
import { text } from './theme';

/** Portrait textures are rasterised at this size; the largest use is about 2 x 110 px. */
const PX = 256;
export const champKey = (id: string) => `champ:${id}`;

/** Rasterises the placeholder champion portraits (src/art/championArt.ts) into Phaser textures in the background. */
export function loadChampionArt(game: Phaser.Game) {
  for (const id of Object.keys(CHAMPION_ART)) {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = PX;
      canvas.getContext('2d')!.drawImage(img, 0, 0, PX, PX);
      if (!game.textures.exists(champKey(id))) game.textures.addCanvas(champKey(id), canvas);
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(championSvg(id, PX)!);
  }
}

export interface ChampIcon {
  root: Phaser.GameObjects.Container;
  /** Resize the round portrait to `d` px across. */
  setSize(d: number): void;
}

/**
 * A champion's round portrait centred on (x, y), `d` px across. Shows the emoji until the texture is ready
 * (or for a champion with no art), then swaps the picture in.
 */
export function champIcon(scene: Phaser.Scene, x: number, y: number, id: string, d: number): ChampIcon {
  const root = scene.add.container(x, y);
  const key = champKey(id);
  let size = d;
  let img: Phaser.GameObjects.Image | null = null;
  let emoji: Phaser.GameObjects.Text | null = null;
  const show = () => {
    if (!root.scene) return; // destroyed while the art was loading
    emoji?.destroy();
    emoji = null;
    img = scene.add.image(0, 0, key).setDisplaySize(size, size);
    root.add(img);
  };
  if (scene.textures.exists(key)) show();
  else {
    emoji = text(scene, 0, 0, CHAMPIONS[id]?.icon ?? '❔', Math.round(d * 0.55)).setOrigin(0.5);
    root.add(emoji);
    if (CHAMPION_ART[id]) {
      const ev = Phaser.Textures.Events.ADD_KEY + key;
      scene.textures.once(ev, show);
      root.once(Phaser.GameObjects.Events.DESTROY, () => scene.textures.off(ev, show));
    }
  }
  return {
    root,
    setSize(n: number) {
      size = n;
      img?.setDisplaySize(n, n);
      emoji?.setFontSize(Math.round(n * 0.55));
    },
  };
}
