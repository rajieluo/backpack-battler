/**
 * Ultimate voice lines. When a champion's ultimate fires, one of its lines is shown as a callout
 * over the ball and spoken with the browser's speech voice (pitch, rate and a female/male voice set the champion's voice).
 * Edit freely: lines rotate in order, and champions with no entry just stay silent.
 */
export interface VoiceDef {
  lines: string[];
  /** Speech pitch, 0 to 2 (1 = normal). */
  pitch: number;
  /** Speech rate, 0.5 to 2 (1 = normal). */
  rate: number;
  /** Callout text colour. */
  color: string;
  /** Which kind of browser voice to pick when the device has both (falls back to any English voice). */
  voice: 'female' | 'male';
}

export const ULT_VOICE: Record<string, VoiceDef> = {
  brakka: { lines: ['Break on me!', 'Not one step further.'], pitch: 0.5, rate: 0.85, color: '#fbbf24', voice: 'male' },
  lyra: { lines: ['The heavens answer!', 'Look up.'], pitch: 1.2, rate: 1.0, color: '#c4b5fd', voice: 'female' },
  pebble: { lines: ["Mountains don't move. I do.", 'Bigger. Stronger. ROCK!'], pitch: 0.3, rate: 0.8, color: '#e7c98a', voice: 'male' },
  wren: { lines: ['Loose them all!', 'Never miss.'], pitch: 1.15, rate: 1.15, color: '#86efac', voice: 'female' },
  kesh: { lines: ['You never saw me.', 'Into the veil.'], pitch: 0.8, rate: 0.9, color: '#a78bfa', voice: 'male' },
  varro: { lines: ['Come home, my blades!', 'Stay sharp.'], pitch: 1.0, rate: 0.95, color: '#e2e8f0', voice: 'female' },
  hektor: { lines: ['Doom from above!', 'Hold still.'], pitch: 0.6, rate: 0.9, color: '#f87171', voice: 'male' },
  fizzwick: { lines: ['Light it up!', "I'm gonna blow!"], pitch: 1.8, rate: 1.25, color: '#fb923c', voice: 'male' },
};
