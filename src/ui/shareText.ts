/**
 * Getting share text out of the game: the phone's share sheet where there is one, else the clipboard.
 * Both need the tap that triggered them (Phaser runs pointer handlers inside the DOM event).
 */

/** True on phones/tablets that offer the system share sheet. Desktops copy instead. */
export function canNativeShare(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function'
    && typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
}

/** Opens the share sheet. Resolves 'shared', 'cancelled' (user closed it) or 'failed'. */
export async function nativeShare(text: string): Promise<'shared' | 'cancelled' | 'failed'> {
  try {
    await navigator.share({ text });
    return 'shared';
  } catch (e) {
    return (e as { name?: string })?.name === 'AbortError' ? 'cancelled' : 'failed';
  }
}

/** Copies text. Tries the Clipboard API, then the old execCommand route (sandboxed iframes). */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* blocked: try the fallback */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

/** Last resort when copying is blocked: the text in a selectable box so it can be copied by hand. */
export function showCopyBox(text: string) {
  const back = document.createElement('div');
  back.style.cssText = 'position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;'
    + 'background:rgba(10,8,20,.72);padding:16px;box-sizing:border-box;';
  const box = document.createElement('div');
  box.style.cssText = 'width:min(440px,100%);background:#2a2440;border:2px solid #8b5cf6;border-radius:18px;padding:18px;'
    + 'box-sizing:border-box;color:#f3efe0;font-family:sans-serif;display:flex;flex-direction:column;gap:12px;';
  const hint = document.createElement('div');
  hint.textContent = 'Copy this text:';
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.readOnly = true;
  ta.rows = 5;
  ta.style.cssText = 'font-size:16px;padding:10px;border-radius:10px;background:#1c1829;color:#f3efe0;border:2px solid #3d3560;'
    + 'resize:none;user-select:text;-webkit-user-select:text;';
  const done = document.createElement('button');
  done.textContent = 'Done';
  done.style.cssText = 'font-size:17px;padding:10px;border-radius:12px;color:#f3efe0;background:#3d3560;border:2px solid rgba(255,255,255,.15);';
  done.onclick = () => back.remove();
  box.append(hint, ta, done);
  back.append(box);
  document.body.append(back);
  ta.focus();
  ta.select();
}
