/**
 * Account screen (Roger, Dec 3): create an account or sign in (username + password), your profile
 * of up to 5 saved runs, sending your profile as a "Beat my profile" challenge (by name or link),
 * your challenge inbox, and results. An HTML overlay like the name dialog, so phones get their own
 * keyboard, password managers and scrolling.
 *
 * Everything shown from other players (names, run names) is set with textContent, never as markup.
 */
import { CHAMPIONS } from '../data';
import {
  AccountError, MAX_SAVED, PASSWORD_MIN, accounts, cleanGhostName, GHOST_NAME_MAX,
  type AccountService, type Challenge, type ChallengeResult, type Profile, type SavedGhost,
} from '../game/accounts';
import { NAME_MAX, setPlayerName } from '../game/playerName';
import { askPlayerName } from './nameDialog';
import { FONT } from './theme';
import { wakeRendering } from './frameRate';

export interface AccountPanelOpts {
  /** Start a "Beat my profile" challenge against this player. */
  onPlay: (ownerId: string) => void;
  /** Called when the panel closes (name chip refresh etc.). */
  onClose?: () => void;
}

let open: HTMLElement | null = null;

const COLORS = { bg: '#2a2440', line: '#3d3560', text: '#f3efe0', dim: '#a59fc0', faint: '#8f89aa', bad: '#f87171', good: '#86efac', gold: '#fde68a' };

function el<K extends keyof HTMLElementTagNameMap>(tag: K, css = '', textContent?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (css) e.style.cssText = css;
  if (textContent !== undefined) e.textContent = textContent;
  return e;
}
function btn(label: string, kind: 'primary' | 'plain' | 'danger' | 'small' = 'plain'): HTMLButtonElement {
  const b = el('button', '', label);
  b.type = 'button';
  const fill = kind === 'primary' ? '#166534' : kind === 'danger' ? '#7f1d1d' : '#3d3560';
  const small = kind === 'small' || kind === 'danger';
  b.style.cssText = `font:inherit;font-size:${small ? 15 : 17}px;padding:${small ? '7px 12px' : '10px 18px'};border-radius:12px;cursor:pointer;`
    + `color:${COLORS.text};border:2px solid rgba(255,255,255,.15);background:${fill};white-space:nowrap;`;
  return b;
}
function input(type: string, placeholder: string, max: number, auto: string): HTMLInputElement {
  const i = el('input', 'font-size:18px;padding:12px 14px;border-radius:10px;border:2px solid #3d3560;background:#1c1829;'
    + `color:${COLORS.text};outline:none;font-family:inherit;user-select:text;-webkit-user-select:text;min-width:0;`);
  i.type = type;
  i.placeholder = placeholder;
  i.maxLength = max;
  i.setAttribute('autocomplete', auto);
  i.setAttribute('aria-label', placeholder);
  return i;
}
const section = (title: string) => {
  const s = el('div', `display:flex;flex-direction:column;gap:8px;border-top:1px solid ${COLORS.line};padding-top:14px;`);
  s.append(el('div', 'font-size:17px;font-weight:bold;', title));
  return s;
};
const champName = (id: string) => CHAMPIONS[id]?.name.split(' ')[0] ?? id;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** The link that opens this game straight on a challenge against `ownerId`. */
export function challengeLink(ownerId: string): string {
  const u = new URL(location.href);
  u.search = '';
  u.hash = '';
  u.searchParams.set('challenge', ownerId);
  return u.toString();
}

/** Opens the account screen. Resolves when it closes. */
export async function openAccountPanel(opts: AccountPanelOpts): Promise<void> {
  open?.remove();
  const back = el('div', 'position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;'
    + 'background:rgba(10,8,20,.72);touch-action:manipulation;padding:16px;box-sizing:border-box;');
  open = back;
  const box = el('div', `width:min(520px,100%);max-height:100%;overflow-y:auto;background:${COLORS.bg};border:2px solid #8b5cf6;border-radius:18px;`
    + `padding:20px;box-sizing:border-box;font-family:${FONT};color:${COLORS.text};display:flex;flex-direction:column;gap:14px;-webkit-overflow-scrolling:touch;`);
  back.append(box);
  document.body.append(back);
  let closed: () => void = () => {};
  const done = new Promise<void>((r) => { closed = r; });
  const close = () => {
    back.remove();
    if (open === back) open = null;
    wakeRendering();
    opts.onClose?.();
    closed();
  };
  back.addEventListener('pointerdown', (e) => { if (e.target === back) close(); });
  back.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') close(); });

  const header = (title: string) => {
    const row = el('div', 'display:flex;align-items:center;justify-content:space-between;gap:10px;');
    row.append(el('div', 'font-size:22px;font-weight:bold;', title));
    const x = btn('✕', 'small');
    x.setAttribute('aria-label', 'Close');
    x.onclick = close;
    row.append(x);
    return row;
  };
  const status = el('div', `font-size:14px;min-height:18px;color:${COLORS.faint};`);
  const say = (msg: string, kind: 'bad' | 'good' | 'dim' = 'dim') => { status.textContent = msg; status.style.color = kind === 'bad' ? COLORS.bad : kind === 'good' ? COLORS.good : COLORS.faint; };
  const fail = (e: unknown) => { say(e instanceof AccountError ? e.message : 'Something went wrong. Try again.', 'bad'); if (!(e instanceof AccountError)) console.warn('[accounts]', e); };

  box.replaceChildren(header('Account'), el('div', `color:${COLORS.dim};`, 'Loading…'));
  wakeRendering();
  const svc = await accounts();
  if (!open || open !== back) return done;
  if (!svc) {
    box.replaceChildren(header('Account'),
      el('div', `color:${COLORS.dim};line-height:1.4;`, 'Accounts and challenges need the online game. You can still set the name opponents see.'),
      status);
    const nameBtn = btn('Set your player name');
    nameBtn.onclick = async () => { close(); await askPlayerName(); };
    box.append(nameBtn);
    return done;
  }
  let me: Profile | null = null;
  try { me = await svc.me(); } catch (e) { fail(e); }
  const render = async () => {
    if (open !== back) return;
    if (me) await renderProfile(svc, me);
    else renderSignIn(svc);
    wakeRendering();
  };

  // --- Signed out: create an account or sign in --------------------------------------------
  const renderSignIn = (svc: AccountService, tab: 'create' | 'signin' = 'create') => {
    const form = el('form', 'display:flex;flex-direction:column;gap:12px;');
    const tabs = el('div', 'display:flex;gap:8px;');
    const tCreate = btn('Create account', tab === 'create' ? 'primary' : 'plain');
    const tSign = btn('Sign in', tab === 'signin' ? 'primary' : 'plain');
    tCreate.onclick = () => renderSignIn(svc, 'create');
    tSign.onclick = () => renderSignIn(svc, 'signin');
    tabs.append(tCreate, tSign);
    const hint = el('div', `font-size:14px;color:${COLORS.dim};line-height:1.4;`, tab === 'create'
      ? `Keep your runs on every device, save up to ${MAX_SAVED} runs to your profile and challenge other players. Your name is ${NAME_MAX} letters, numbers or spaces at most, and it's what opponents see. No email needed, but there's no password reset, so keep your password safe.`
      : 'Sign in to your account on this device. Runs you play here from now on go to your account.');
    const user = input('text', 'Player name', NAME_MAX, 'username');
    user.addEventListener('input', () => {
      const ok = user.value.replace(/[^A-Za-z0-9 ]+/g, '').replace(/ {2,}/g, ' ').replace(/^ +/, '').slice(0, NAME_MAX);
      if (ok !== user.value) user.value = ok;
    });
    const pass = input('password', 'Password', 72, tab === 'create' ? 'new-password' : 'current-password');
    const submit = btn(tab === 'create' ? 'Create account' : 'Sign in', 'primary');
    submit.type = 'submit';
    form.append(user, pass, submit);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (tab === 'create' && pass.value.length < PASSWORD_MIN) return say(`Password: at least ${PASSWORD_MIN} characters.`, 'bad');
      submit.disabled = true;
      say(tab === 'create' ? 'Creating your account…' : 'Signing in…');
      try {
        me = tab === 'create' ? await svc.register(user.value, pass.value) : await svc.signIn(user.value, pass.value);
        setPlayerName(me.username);
        say(tab === 'create' ? `Welcome, ${me.username}!` : `Signed in as ${me.username}.`, 'good');
        await render();
      } catch (err) {
        fail(err);
        submit.disabled = false;
      }
    });
    const nameOnly = btn('Just set a name (no account)', 'small');
    nameOnly.onclick = async () => { close(); await askPlayerName(); };
    box.replaceChildren(header('Account'), tabs, hint, form, status, nameOnly);
    setTimeout(() => user.focus(), 30);
  };

  // --- Signed in: profile, challenges, results ----------------------------------------------
  const renderProfile = async (svc: AccountService, p: Profile) => {
    const top = el('div', 'display:flex;align-items:center;justify-content:space-between;gap:10px;');
    top.append(el('div', 'font-size:18px;', `👤 ${p.username}`));
    if (svc.passwords) {
      const out = btn('Sign out', 'small');
      out.onclick = async () => {
        out.disabled = true;
        try { await svc.signOut(); me = null; await render(); } catch (e) { fail(e); out.disabled = false; }
      };
      top.append(out);
    }
    const body = el('div', 'display:flex;flex-direction:column;gap:14px;');
    box.replaceChildren(header('Your profile'), top, status, body);
    body.append(el('div', `color:${COLORS.dim};`, 'Loading…'));
    let mine: SavedGhost[] = [], inbox: Challenge[] = [], results: ChallengeResult[] = [], everyone: SavedGhost[] = [];
    try {
      [mine, inbox, results, everyone] = await Promise.all([svc.myGhosts(), svc.inbox(), svc.results(), svc.browse ? svc.browse() : Promise.resolve([])]);
    } catch (e) { fail(e); }
    if (open !== back) return;
    body.replaceChildren();

    // Your saved runs.
    const runs = section(`👻 Your runs (${mine.length}/${MAX_SAVED})`);
    runs.append(el('div', `font-size:14px;color:${COLORS.dim};line-height:1.35;`,
      'Players who challenge you fight one of these each round. Save runs from the end of a run or from Past runs.'));
    for (const g of mine) {
      const row = el('div', `display:flex;align-items:center;gap:10px;background:#221d36;border-radius:12px;padding:10px 12px;`);
      const info = el('div', 'flex:1;min-width:0;');
      info.append(el('div', 'font-weight:bold;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;', g.name));
      info.append(el('div', `font-size:14px;color:${COLORS.dim};`, `${champName(g.championId)} · 🏆 ${g.wins} wins · ${plural(g.rounds, 'round')}`));
      const del = btn('Delete', 'danger');
      del.onclick = async () => {
        if (del.textContent !== 'Sure?') { del.textContent = 'Sure?'; return; }
        del.disabled = true;
        try { await svc.deleteGhost(g.id); await render(); } catch (e) { fail(e); del.disabled = false; }
      };
      row.append(info, del);
      runs.append(row);
    }
    if (!mine.length) runs.append(el('div', `color:${COLORS.faint};font-size:15px;`, 'No saved runs yet.'));
    body.append(runs);

    // Send your profile.
    if (svc.sendByName || svc.links) {
      const send = section('🎯 Challenge a player');
      const avg = mine.length ? Math.round((mine.reduce((s, g) => s + g.wins, 0) / mine.length) * 10) / 10 : 0;
      send.append(el('div', `font-size:14px;color:${COLORS.dim};line-height:1.35;`, mine.length
        ? `They play a run against your saved runs, and beat your profile with more than ${avg} wins (your average).`
        : 'Save a run first, then send your profile.'));
      if (svc.sendByName) {
        const row = el('form', 'display:flex;gap:8px;');
        const to = input('text', 'Player name', NAME_MAX, 'off');
        to.style.flex = '1';
        const go = btn('Send', 'primary');
        go.type = 'submit';
        row.append(to, go);
        row.addEventListener('submit', async (e) => {
          e.preventDefault();
          go.disabled = true;
          try { await svc.send(to.value); say(`Sent to ${to.value.trim()}.`, 'good'); to.value = ''; } catch (err) { fail(err); }
          go.disabled = false;
        });
        if (!mine.length) { to.disabled = true; go.disabled = true; }
        send.append(row);
      }
      if (svc.links && mine.length) {
        const copy = btn('🔗 Copy challenge link');
        copy.onclick = async () => {
          const link = challengeLink(p.id);
          try {
            if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: 'Beat my Backpack Battler profile', url: link });
            else { await navigator.clipboard.writeText(link); say('Link copied. Anyone who opens it can take on your profile.', 'good'); }
          } catch {
            say(link, 'dim'); // clipboard blocked: show it to copy by hand
          }
        };
        send.append(copy);
      }
      body.append(send);
    }

    // Challenges sent to you.
    if (svc.sendByName) {
      const ib = section(`📬 Challenges for you${inbox.length ? ` (${inbox.length})` : ''}`);
      for (const c of inbox) {
        const row = el('div', 'display:flex;align-items:center;gap:8px;background:#221d36;border-radius:12px;padding:10px 12px;');
        row.append(el('div', 'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;', `${c.fromName} challenged you`));
        const play = btn('Play', 'primary');
        play.onclick = () => { close(); opts.onPlay(c.fromId); };
        const x = btn('✕', 'small');
        x.setAttribute('aria-label', 'Dismiss');
        x.onclick = async () => { try { await svc.dismiss(c.id); await render(); } catch (e) { fail(e); } };
        row.append(play, x);
        ib.append(row);
      }
      if (!inbox.length) ib.append(el('div', `color:${COLORS.faint};font-size:15px;`, 'Nothing yet.'));
      body.append(ib);
    }

    // Prototype: no links or names, so list everyone's profiles to challenge.
    if (svc.browse) {
      const owners = new Map<string, SavedGhost[]>();
      for (const g of everyone) if (g.ownerId !== p.id) owners.set(g.ownerId, [...(owners.get(g.ownerId) ?? []), g]);
      const br = section('🎯 Players to challenge');
      for (const [ownerId, gs] of owners) {
        const row = el('div', 'display:flex;align-items:center;gap:8px;background:#221d36;border-radius:12px;padding:10px 12px;');
        row.append(el('div', 'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;', `${gs[0].ownerName} · ${plural(gs.length, 'run')}`));
        const play = btn('Play', 'primary');
        play.onclick = () => { close(); opts.onPlay(ownerId); };
        row.append(play);
        br.append(row);
      }
      if (!owners.size) br.append(el('div', `color:${COLORS.faint};font-size:15px;`, 'No other player has saved a run yet.'));
      body.append(br);
    }

    // Results.
    const rs = section('🏅 Results');
    for (const r of results.slice(0, 20)) {
      const verdict = r.mine
        ? `${r.beat ? '✅ You beat' : '❌ You lost to'} ${r.ownerName}'s profile: ${r.wins} wins vs ${r.target}`
        : `${r.beat ? '⚠️' : '🛡️'} ${r.playerName} (${champName(r.championId)}) ${r.beat ? 'beat' : "couldn't beat"} your profile: ${r.wins} wins vs ${r.target}`;
      rs.append(el('div', `font-size:15px;line-height:1.35;color:${r.beat === r.mine ? COLORS.good : COLORS.text};`, verdict));
    }
    if (!results.length) rs.append(el('div', `color:${COLORS.faint};font-size:15px;`, 'No challenge results yet.'));
    body.append(rs);
  };

  await render();
  return done;
}

/** Asks for a name for a run being saved to the profile. Resolves with the name, or null if cancelled. */
export function askRunName(suggested: string): Promise<string | null> {
  return new Promise((resolve) => {
    const back = el('div', 'position:fixed;inset:0;z-index:1001;display:flex;align-items:center;justify-content:center;'
      + 'background:rgba(10,8,20,.72);touch-action:manipulation;padding:16px;box-sizing:border-box;');
    const form = el('form', `width:min(420px,100%);background:${COLORS.bg};border:2px solid #8b5cf6;border-radius:18px;padding:22px;`
      + `box-sizing:border-box;font-family:${FONT};color:${COLORS.text};display:flex;flex-direction:column;gap:14px;`);
    form.append(el('div', 'font-size:20px;font-weight:bold;', 'Save this run to your profile'));
    form.append(el('div', `font-size:14px;color:${COLORS.dim};line-height:1.35;`, 'Players who challenge you will fight its boards, round by round.'));
    const name = input('text', 'Run name', GHOST_NAME_MAX, 'off');
    name.value = suggested;
    const row = el('div', 'display:flex;gap:10px;justify-content:flex-end;');
    const cancel = btn('Cancel');
    const save = btn('Save', 'primary');
    save.type = 'submit';
    row.append(cancel, save);
    form.append(name, row);
    back.append(form);
    document.body.append(back);
    const close = (v: string | null) => { back.remove(); wakeRendering(); resolve(v); };
    form.addEventListener('submit', (e) => { e.preventDefault(); close(cleanGhostName(name.value) || suggested); });
    cancel.onclick = () => close(null);
    back.addEventListener('pointerdown', (e) => { if (e.target === back) close(null); });
    back.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') close(null); });
    setTimeout(() => { name.focus(); name.select(); }, 30);
  });
}
