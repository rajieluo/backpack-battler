/**
 * Taking on a "Beat my profile" challenge (Roger, Dec 3): from the inbox, a challenge link or (in
 * the prototype) the player list. Shows whose profile it is and its target, lets you pick your
 * champion, then starts a challenge run (game/challenge.ts) in its own save slot.
 */
import type Phaser from 'phaser';
import { CHAMPION_LIST, CHAMPIONS } from '../data';
import { accounts } from '../game/accounts';
import { newChallenge } from '../game/challenge';
import { newRun, saveRun, type RunState } from '../game/run';
import { session } from '../game/session';
import { getPlayerName } from '../game/playerName';
import { FONT } from './theme';
import { wakeRendering } from './frameRate';

export const PICK_KEY = 'backpack-battler:champion';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, css = '', textContent?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (css) e.style.cssText = css;
  if (textContent !== undefined) e.textContent = textContent;
  return e;
}
const btnCss = (fill: string) => `font:inherit;font-size:17px;padding:10px 16px;border-radius:12px;cursor:pointer;color:#f3efe0;border:2px solid rgba(255,255,255,.15);background:${fill};`;

/** Opens the challenge card for `ownerId`'s profile; Play starts the run. */
export async function startChallenge(scene: Phaser.Scene, ownerId: string): Promise<void> {
  const back = el('div', 'position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;'
    + 'background:rgba(10,8,20,.72);touch-action:manipulation;padding:16px;box-sizing:border-box;');
  const box = el('div', `width:min(480px,100%);max-height:100%;overflow-y:auto;background:#2a2440;border:2px solid #fde68a;border-radius:18px;padding:22px;`
    + `box-sizing:border-box;font-family:${FONT};color:#f3efe0;display:flex;flex-direction:column;gap:14px;`);
  back.append(box);
  document.body.append(back);
  const close = () => { back.remove(); wakeRendering(); };
  back.addEventListener('pointerdown', (e) => { if (e.target === back) close(); });
  back.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') close(); });
  const closeBtn = el('button', btnCss('#3d3560'), 'Close');
  closeBtn.type = 'button';
  closeBtn.onclick = close;
  box.append(el('div', 'color:#a59fc0;', 'Loading challenge…'));
  wakeRendering();

  let profile = null;
  try {
    profile = await (await accounts())?.profile(ownerId) ?? null;
  } catch (e) { console.warn('[challenge]', e); }
  if (!back.isConnected) return;
  if (!profile || !profile.ghosts.length) {
    box.replaceChildren(el('div', 'font-size:20px;font-weight:bold;', '🎯 Challenge'),
      el('div', 'color:#a59fc0;line-height:1.4;', profile ? `${profile.owner.username} has no saved runs right now.` : "Couldn't find this challenge. The player may have removed it, or you're offline."),
      closeBtn);
    wakeRendering();
    return;
  }
  const { owner, ghosts } = profile;
  const challenge = newChallenge(owner.id, owner.username, ghosts.map((g) => ({ ...g.run, savedName: g.name })));
  let picked = (() => { try { return localStorage.getItem(PICK_KEY) ?? CHAMPION_LIST[0].id; } catch { return CHAMPION_LIST[0].id; } })();
  if (!CHAMPIONS[picked]) picked = CHAMPION_LIST[0].id;

  box.replaceChildren();
  box.append(el('div', 'font-size:22px;font-weight:bold;', `🎯 Beat ${owner.username}'s profile`));
  box.append(el('div', 'color:#c9c2e6;line-height:1.4;font-size:16px;',
    `Play a full run. Every round you fight one of ${owner.username}'s ${ghosts.length} saved ${ghosts.length === 1 ? 'run' : 'runs'} at that round. `
    + `Finish with more than ${challenge.target} wins (their average) to beat the profile.`));
  const list = el('div', 'display:flex;flex-direction:column;gap:4px;font-size:14px;color:#a59fc0;');
  for (const g of ghosts) list.append(el('div', '', `👻 ${g.name} · ${CHAMPIONS[g.championId]?.name.split(' ')[0] ?? g.championId} · 🏆 ${g.wins}`));
  box.append(list);
  box.append(el('div', 'font-size:16px;font-weight:bold;', 'Play as'));
  const champs = el('div', 'display:flex;flex-wrap:wrap;gap:8px;');
  const paint = () => champs.querySelectorAll('button').forEach((b) => {
    (b as HTMLButtonElement).style.background = b.dataset.id === picked ? '#6d28d9' : '#3d3560';
  });
  for (const c of CHAMPION_LIST) {
    const b = el('button', btnCss('#3d3560') + 'font-size:15px;padding:8px 12px;', `${c.icon} ${c.name.split(' ')[0]}`);
    b.type = 'button';
    b.dataset.id = c.id;
    b.onclick = () => { picked = c.id; paint(); };
    champs.append(b);
  }
  paint();
  box.append(champs);
  const row = el('div', 'display:flex;gap:10px;justify-content:flex-end;');
  const play = el('button', btnCss('#166534'), 'Play');
  play.type = 'button';
  play.onclick = () => {
    close();
    try { localStorage.setItem(PICK_KEY, picked); } catch { /* ignore */ }
    const run = newRun(undefined, picked);
    run.challenge = challenge;
    saveRun(run); // replaces an unfinished challenge run, never the normal one
    session.run = run;
    session.battle = null;
    scene.scene.start('shop');
  };
  closeBtn.textContent = 'Not now';
  row.append(closeBtn, play);
  box.append(row);
  wakeRendering();
}

/** Sends a finished challenge run's result to the challenged player (once). */
export function postChallengeResult(run: RunState): void {
  const c = run.challenge;
  if (!c || c.posted) return;
  c.posted = true;
  void accounts().then((svc) => svc?.postResult({
    ownerId: c.ownerId, playerName: getPlayerName(), championId: run.championId,
    wins: run.wins, lives: run.lives, target: c.target, beat: run.wins > c.target,
  })).catch((e) => console.warn('[challenge] result not sent', e));
}
