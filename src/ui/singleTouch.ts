import Phaser from 'phaser';

/**
 * One interaction at a time (Roger, Dec 1).
 *
 * The first finger down owns the input. Any finger that lands while another one is already down is a
 * "second touch": it never reaches buttons, items, drags or scene pointer handlers, so it can't start a
 * second drag or tap anything. If it is a quick tap, the scene gets a `secondarytap` event instead
 * (the shop uses it to rotate the item being dragged). Each touch is classified when it goes down and
 * keeps that role until it lifts, so nothing stays stuck if the first finger lifts first.
 */

/** Max movement (px) and duration (ms) for a second touch to count as a tap. */
const TAP_MOVE = 14;
const TAP_MS = 450;

export const SECONDARY_TAP = 'secondarytap';

type Tagged = Phaser.Input.Pointer & { _secDown?: number; _sec?: boolean };

function isSecondary(p: Tagged, all: Phaser.Input.Pointer[]): boolean {
  if (p._secDown !== p.downTime) {
    p._secDown = p.downTime;
    p._sec = all.some((o) => o !== p && o.isDown && o.downTime <= p.downTime);
  }
  return !!p._sec;
}

export function installSingleTouch() {
  const proto = Phaser.Input.InputPlugin.prototype as unknown as {
    update(this: Phaser.Input.InputPlugin, type: number, pointers: Phaser.Input.Pointer[]): boolean;
  };
  const update = proto.update;
  proto.update = function (type, pointers) {
    const all = this.manager.pointers;
    const primary: Phaser.Input.Pointer[] = [];
    for (const p of pointers) {
      if (!isSecondary(p as Tagged, all)) {
        primary.push(p);
        continue;
      }
      const up = type === Phaser.Input.TOUCH_END || type === Phaser.Input.MOUSE_UP;
      if (up && this.isActive() && p.getDistance() <= TAP_MOVE && p.upTime - p.downTime <= TAP_MS) this.emit(SECONDARY_TAP, p);
    }
    return primary.length ? update.call(this, type, primary) : false;
  };
}
