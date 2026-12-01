/**
 * Profanity filter for player names (Roger, Dec 1). Deliberately small and conservative:
 * - Roots that almost never appear inside innocent words are matched anywhere, after undoing
 *   leetspeak, spacing/punctuation and stretched letters ("f.u.c.k", "sh1t", "fuuuck").
 * - Short words that hide inside innocent ones ("ass" in "class", "cum" in "cucumber") only
 *   match as whole words (or when the whole name spells them, "a s s").
 * - A few known innocent words that contain a root are removed before matching.
 * Names are checked when entered and again when shown, so filtered ghosts show the fallback name.
 */

const LEET: Record<string, string> = {
  '0': 'o', '1': 'i', '!': 'i', '|': 'i', '3': 'e', '4': 'a', '@': 'a', '5': 's', '$': 's',
  '7': 't', '+': 't', '8': 'b', '9': 'g', '6': 'g', '2': 'z', '€': 'e', '¡': 'i',
};

/** Matched anywhere inside a word. */
const ROOTS = [
  'fuck', 'fuk', 'fck', 'phuck', 'fvck', 'shit', 'cunt', 'bitch', 'biatch', 'whore', 'slut', 'nigger', 'nigga',
  'faggot', 'fagot', 'retard', 'dickhead', 'asshole', 'arsehole', 'motherf', 'wank', 'twat', 'pussy', 'penis',
  'vagina', 'dildo', 'blowjob', 'handjob', 'molest', 'pedo', 'paedo', 'nazi', 'hitler', 'tranny',
  'bastard', 'jizz', 'cocksuck', 'porn', 'hentai', 'killyourself',
];

/** Matched only as a whole word (they hide inside innocent words: "class", "cucumber", "spice"). */
const WORDS = new Set([
  'ass', 'arse', 'fag', 'fags', 'cum', 'cock', 'cocks', 'dick', 'dicks', 'tit', 'tits', 'titty', 'piss', 'rape', 'raped',
  'sex', 'sexy', 'nude', 'nudes', 'hoe', 'hoes', 'coon', 'gook', 'homo', 'dyke', 'anal', 'anus', 'semen',
  'boob', 'boobs', 'rapist', 'rapists', 'butthole', 'prick', 'skank', 'thot', 'negro', 'wtf', 'stfu', 'gtfo', 'milf', 'spunk', 'bollocks',
  'bellend', 'nonce', 'slag', 'kike', 'spic', 'chink', 'boner', 'kys', 'niga', 'jew', 'jews',
]);

/** Innocent words that contain a root; blanked out before the root search. */
const SAFE = [
  'scunthorpe', 'snigger', 'matsushita', 'yamashita', 'kinoshita', 'morishita', 'shitake', 'shiitake', 'penistone', 'retardant', 'torpedo', 'speedo', 'pedometer',
  'encyclopedia', 'centipede', 'millipede', 'stampede', 'orthopedic', 'expedition', 'expedite', 'impede', 'pedal',
  'pedant', 'pedest', 'pediatric', 'pedigree', 'swank', 'pussycat', 'pussywillow', 'wankel', 'nazir',
];

const squash = (s: string) => s.replace(/(.)\1+/g, '$1');
const deleet = (s: string) =>
  [...s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')].map((c) => LEET[c] ?? c).join('');

/**
 * Words of the name after undoing leetspeak, with runs of 1-2 letter pieces glued back together,
 * so "f u c k", "f.u.c.k" and "sh it" become one word but "Happen Is" stays two.
 */
function words(name: string): string[] {
  const parts = deleet(name).split(/[^a-z]+/).filter(Boolean);
  const out: string[] = [];
  let run = '';
  for (const p of parts) {
    if (p.length <= 2) { run += p; continue; }
    if (run) { out.push(run); run = ''; }
    out.push(p);
  }
  if (run) out.push(run);
  return out;
}

/** True when a name should not be shown to other players. */
export function isOffensiveName(name: string): boolean {
  if (!name) return false;
  for (const w of words(name)) {
    if (WORDS.has(w) || WORDS.has(squash(w))) return true;
    let hay = w;
    for (const safe of SAFE) hay = hay.split(safe).join('|');
    if (ROOTS.some((r) => hay.includes(r) || squash(hay).includes(r))) return true;
  }
  return false;
}
