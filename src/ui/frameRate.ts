import type Phaser from 'phaser';

/**
 * Keeps the game from cooking phones.
 *
 * Phaser normally redraws the whole canvas on every display refresh (60 or 120 times a second), even on
 * screens where nothing moves. This module:
 *  - caps fights at 60 fps and every other screen at 30 fps;
 *  - puts the game loop to sleep (no updates, no redraws) on the shop and menu screens, and on a paused fight
 *    or its results panel, once nothing is animating: no tweens, no timers, no camera effect, and no touch/mouse/key input for IDLE_MS;
 *  - wakes it straight away on any input, resize, tab return or newly loaded texture.
 * While asleep the canvas keeps showing the last frame, so nothing visibly changes.
 */

/** Scenes that play back a fight. They get the higher cap, and never sleep while `playing` is true. */
const FIGHT_SCENES = new Set(['battle']);
const FIGHT_FPS = 60;
const SCREEN_FPS = 30;
/** Stay awake this long after the last input or scene change, so taps, drags and scene starts finish drawing. */
const IDLE_MS = 1200;

/**
 * Phaser skips a frame when less than 1000/limit ms has piled up, so a limit exactly equal to the
 * display rate drops frames on jitter. Aim a few ms under: 60 Hz screens then draw every frame at a
 * 60 cap and every 2nd at 30; 120 Hz screens draw every 2nd frame at 60 and every 4th at 30.
 */
const limitRate = (fps: number) => 1000 / fps - 3;

type Loop = Phaser.Core.TimeStep & { _limitRate: number };
type ClockInternals = { _active: unknown[]; _pendingInsertion: unknown[] };

let game: Phaser.Game | undefined;
let lastActivity = 0;
let lastScene = '';

/** Call once right after `new Phaser.Game(...)`. The game config must set an fps limit so the limited step is used. */
export function installFrameRate(g: Phaser.Game) {
  game = g;
  lastActivity = performance.now();
  g.events.on('postrender', afterFrame);

  const poke = () => wakeRendering();
  const opts = { capture: true, passive: true } as const;
  for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'touchstart', 'touchmove', 'touchend', 'wheel', 'keydown', 'keyup']) {
    window.addEventListener(ev, poke, opts);
  }
  window.addEventListener('resize', poke);
  window.addEventListener('orientationchange', poke);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) poke();
  });
  g.textures.on('addtexture', poke);
}

/** Restart rendering (if asleep) and keep it running for at least IDLE_MS. Safe to call any time. */
export function wakeRendering() {
  lastActivity = performance.now();
  const loop = game?.loop;
  if (!loop || loop.running) return;
  // Start timing from now, so the first step after waking doesn't see the whole sleep as one huge delta.
  // (Not loop.resetDelta(): that also starts Phaser's 120-frame "panic" cool-down, which clamps every delta
  // and made fights started right after a wake play back in slow motion.)
  loop.lastTime = performance.now();
  loop.delta = 0;
  loop.wake();
}

function afterFrame() {
  if (!game) return;
  const loop = game.loop as Loop;
  const scene = game.scene.getScenes(true)[0] as Phaser.Scene | undefined;
  const key = scene?.sys.settings.key ?? '';
  const fight = FIGHT_SCENES.has(key);
  const live = fight && (scene as { playing?: boolean }).playing !== false;

  loop._limitRate = limitRate(fight ? FIGHT_FPS : SCREEN_FPS);

  if (key !== lastScene) {
    lastScene = key;
    lastActivity = performance.now();
  }
  if (!scene || live || performance.now() - lastActivity < IDLE_MS || isAnimating(scene)) return;
  loop.sleep();
}

/** True while anything in the scene would change on its own from one frame to the next. */
function isAnimating(scene: Phaser.Scene): boolean {
  if (scene.tweens.getTweens().length > 0) return true;
  const clock = scene.time as unknown as ClockInternals;
  if (clock._active.length > 0 || clock._pendingInsertion.length > 0) return true;
  const cam = scene.cameras.main;
  return cam.fadeEffect.isRunning || cam.flashEffect.isRunning || cam.shakeEffect.isRunning || cam.panEffect.isRunning || cam.zoomEffect.isRunning;
}
