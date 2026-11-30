/**
 * Embed rendered voice clips into src/data/voiceClips.ts.
 *
 *   npx vite-node scripts/voice-clips.ts <folder>
 *
 * The folder holds one file per line, named <championId>-<lineNumber>.<ext>, with lineNumber
 * counting from 1 in the order of src/data/voiceLines.ts (e.g. brakka-1.mp3 = "Break on me!").
 * MP3 is embedded as is. WAV/OGG/FLAC are converted to mono 56 kbps MP3 with ffmpeg (trimmed,
 * normalised) when ffmpeg is installed.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ULT_VOICE } from '../src/data/voiceLines';

const dir = process.argv[2];
if (!dir || !existsSync(dir)) throw new Error('usage: npx vite-node scripts/voice-clips.ts <folder>');
const tmp = mkdtempSync(join(tmpdir(), 'clips-'));
const out: Record<string, string> = {};
const missing: string[] = [];

for (const [champ, v] of Object.entries(ULT_VOICE)) {
  v.lines.forEach((line, i) => {
    const base = `${champ}-${i + 1}`;
    const file = readdirSync(dir).find((f) => f.replace(/\.[^.]+$/, '') === base);
    if (!file) { missing.push(`${base} "${line}"`); return; }
    let path = join(dir, file);
    if (!file.toLowerCase().endsWith('.mp3')) {
      const mp3 = join(tmp, `${base}.mp3`);
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', path, '-ac', '1', '-ar', '24000',
        '-af', 'silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,loudnorm=I=-16:TP=-1',
        '-b:a', '56k', mp3]);
      path = mp3;
    }
    const b64 = readFileSync(path).toString('base64');
    out[line] = `data:audio/mpeg;base64,${b64}`;
    console.log(`${base}: ${(b64.length / 1024).toFixed(0)} KB  "${line}"`);
  });
}

const body = Object.entries(out).map(([k, v]) => `  ${JSON.stringify(k)}:\n    '${v}',`).join('\n');
const src = readFileSync('src/data/voiceClips.ts', 'utf8');
const header = src.slice(0, src.indexOf('export const VOICE_CLIPS'));
writeFileSync('src/data/voiceClips.ts', `${header}export const VOICE_CLIPS: Record<string, string> = {\n${body}\n};\n`);
console.log(`embedded ${Object.keys(out).length} clips`);
if (missing.length) console.log(`no clip (browser voice used): ${missing.join(', ')}`);
