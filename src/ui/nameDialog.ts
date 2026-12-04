/**
 * Name entry on the main menu. A small HTML overlay (not a Phaser text object) so phones get their
 * own keyboard, paste and autocorrect. Resolves with the saved name, or null if cancelled.
 */
import { NAME_MAX, cleanName, getPlayerName, markNameAsked, nameProblem, setPlayerName } from '../game/playerName';
import { FONT } from './theme';
import { tryDevCode } from '../game/devUnlock';
import { wakeRendering } from './frameRate';

let open: HTMLElement | null = null;

export function askPlayerName(opts: { first?: boolean } = {}): Promise<string | null> {
  open?.remove();
  return new Promise((resolve) => {
    const back = document.createElement('div');
    open = back;
    back.style.cssText = 'position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;'
      + 'background:rgba(10,8,20,.72);touch-action:manipulation;padding:16px;box-sizing:border-box;';
    const box = document.createElement('form');
    box.style.cssText = `width:min(420px,100%);background:#2a2440;border:2px solid #8b5cf6;border-radius:18px;padding:22px;`
      + `box-sizing:border-box;font-family:${FONT};color:#f3efe0;display:flex;flex-direction:column;gap:14px;`;
    const title = document.createElement('div');
    title.textContent = opts.first ? 'What should opponents call you?' : 'Your player name';
    title.style.cssText = 'font-size:20px;font-weight:bold;';
    const hint = document.createElement('div');
    hint.textContent = `Saved with your runs, so players who fight your ghost see it. Up to ${NAME_MAX} letters, numbers and spaces.`;
    hint.style.cssText = 'font-size:14px;color:#a59fc0;line-height:1.35;';
    const input = document.createElement('input');
    input.type = 'text';
    input.value = getPlayerName();
    input.maxLength = NAME_MAX;
    input.placeholder = 'Your name';
    input.setAttribute('autocomplete', 'nickname');
    input.enterKeyHint = 'done';
    input.setAttribute('aria-label', 'Player name');
    // 16px+ keeps iOS from zooming the page when the field is focused.
    input.style.cssText = 'font-size:18px;padding:12px 14px;border-radius:10px;border:2px solid #3d3560;'
      + 'background:#1c1829;color:#f3efe0;outline:none;font-family:inherit;user-select:text;-webkit-user-select:text;';
    const count = document.createElement('div');
    count.style.cssText = 'font-size:13px;color:#8f89aa;text-align:right;margin-top:-8px;';
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:10px;justify-content:flex-end;';
    const mk = (label: string, primary: boolean) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.type = primary ? 'submit' : 'button';
      b.style.cssText = `font:inherit;font-size:17px;padding:10px 18px;border-radius:12px;cursor:pointer;color:#f3efe0;`
        + `border:2px solid rgba(255,255,255,.15);background:${primary ? '#166534' : '#3d3560'};`;
      return b;
    };
    const cancel = mk(opts.first ? 'Skip' : 'Cancel', false);
    const save = mk('Save', true);
    row.append(cancel, save);
    box.append(title, hint, input, count, row);
    back.append(box);
    document.body.append(back);

    const update = () => {
      const n = cleanName(input.value).length;
      const problem = nameProblem(input.value);
      count.textContent = problem ?? `${n}/${NAME_MAX}`;
      count.style.color = problem ? '#f87171' : '#8f89aa';
      input.style.borderColor = problem ? '#f87171' : '#3d3560';
      save.disabled = !!problem;
      save.style.opacity = problem ? '0.45' : '1';
    };
    // Drop anything but letters, numbers and spaces as it's typed or pasted.
    input.addEventListener('input', () => {
      const ok = input.value.replace(/[^A-Za-z0-9 ]+/g, '').replace(/ {2,}/g, ' ').replace(/^ +/, '').slice(0, NAME_MAX);
      if (ok !== input.value) input.value = ok;
      update();
    });
    update();

    const close = (result: string | null) => {
      back.remove();
      if (open === back) open = null;
      wakeRendering();
      resolve(result);
    };
    box.addEventListener('submit', (e) => {
      e.preventDefault();
      // Dev code (Roger, Dec 4): (un)locks an unreleased champion and leaves the name as it was.
      const dev = tryDevCode(input.value);
      if (dev) {
        markNameAsked();
        input.value = getPlayerName();
        title.textContent = `🧪 ${dev.name} ${dev.unlocked ? 'unlocked' : 'locked again'} on this device`;
        hint.textContent = dev.unlocked
          ? 'Dev unlock: your runs with this champion are recorded, but only meet players who unlocked it too. Enter the code again to lock it.'
          : 'This champion is hidden again until it is released.';
        update();
        return;
      }
      if (nameProblem(input.value)) { update(); input.focus(); return; }
      close(setPlayerName(input.value));
    });
    cancel.addEventListener('click', () => { if (opts.first) markNameAsked(); close(null); });
    back.addEventListener('pointerdown', (e) => { if (e.target === back) { if (opts.first) markNameAsked(); close(null); } });
    // Keep keys typed here away from the game.
    back.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') cancel.click(); });
    setTimeout(() => input.focus(), 30);
  });
}
