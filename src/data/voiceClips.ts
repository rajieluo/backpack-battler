/**
 * Pre-rendered voice clips for the ultimate lines in voiceLines.ts, embedded as data: URIs
 * (the game ships as one HTML file). Keyed by the exact line text: if a line is edited and no clip
 * matches it any more, the game falls back to the browser's speech voice.
 *
 * Format: mono MP3 (plays on every browser, including iOS Safari), about 48-64 kbps, trimmed,
 * peak-normalised to about -1 dBFS. Generate with `npx vite-node scripts/voice-clips.ts <folder>` (see that script for file names).
 */
export const VOICE_CLIPS: Record<string, string> = {};
