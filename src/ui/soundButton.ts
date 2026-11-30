import Phaser from 'phaser';
import { sfx } from '../audio/sfx';
import { C, text } from './theme';

const icon = () => (sfx.muted || sfx.volume === 0 ? '🔇' : sfx.volume < 0.34 ? '🔈' : sfx.volume < 0.67 ? '🔉' : '🔊');

/** Steps a tap cycles through: loud, medium, quiet, off. */
const STEPS = [1, 0.6, 0.3];

/**
 * Small speaker button. Tap cycles volume 100% → 60% → 30% → muted → 100%.
 * Returns the container so scenes can add it to a layer.
 */
export function soundButton(scene: Phaser.Scene, x: number, y: number, w = 56, h = 50) {
  const c = scene.add.container(x, y);
  const bg = scene.add.graphics();
  bg.fillStyle(C.button, 1).fillRoundedRect(-w / 2, -h / 2, w, h, 12);
  bg.lineStyle(2, 0xffffff, 0.15).strokeRoundedRect(-w / 2, -h / 2, w, h, 12);
  const t = text(scene, 0, 0, icon(), 24).setOrigin(0.5);
  c.add([bg, t]);
  c.setSize(w, h);
  c.setInteractive({ useHandCursor: true }).on('pointerup', (_p: unknown, _x: number, _y: number, e?: Phaser.Types.Input.EventData) => {
    e?.stopPropagation();
    if (sfx.muted || sfx.volume === 0) sfx.setVolume(STEPS[0]);
    else {
      const i = STEPS.findIndex((s) => sfx.volume >= s - 0.01);
      if (i < 0 || i === STEPS.length - 1) sfx.setMuted(true);
      else sfx.setVolume(STEPS[i + 1]);
    }
    t.setText(icon());
    sfx.play('click');
  });
  return c;
}

/** Speaker toggle plus a draggable volume slider (used on the menu). */
export function volumeSlider(scene: Phaser.Scene, x: number, y: number, width: number) {
  const root = scene.add.container(0, 0);
  const btn = soundButton(scene, x, y);
  const t = btn.list[1] as Phaser.GameObjects.Text;
  const x0 = x + 44;
  const g = scene.add.graphics();
  const draw = () => {
    const v = sfx.muted ? 0 : sfx.volume;
    g.clear();
    g.fillStyle(0x3d3560, 1).fillRoundedRect(x0, y - 5, width, 10, 5);
    g.fillStyle(C.accent, 1).fillRoundedRect(x0, y - 5, Math.max(10, width * v), 10, 5);
    g.fillStyle(0xf3efe0, 1).fillCircle(x0 + width * v, y, 14);
    t.setText(icon());
  };
  const zone = scene.add.zone(x0 - 16, y - 26, width + 32, 52).setOrigin(0).setInteractive({ useHandCursor: true, draggable: true });
  const setFrom = (px: number) => {
    const v = Math.round(Math.min(1, Math.max(0, (px - x0) / width)) * 20) / 20;
    if (v === 0) { sfx.setVolume(0); sfx.setMuted(true); } else sfx.setVolume(v);
    draw();
  };
  zone.on('pointerdown', (p: Phaser.Input.Pointer) => setFrom(p.x));
  zone.on('drag', (p: Phaser.Input.Pointer) => setFrom(p.x));
  zone.on('pointerup', () => sfx.play('click'));
  zone.on('dragend', () => sfx.play('click'));
  btn.on('pointerup', draw);
  draw();
  root.add([btn, g, zone]);
  return root;
}
