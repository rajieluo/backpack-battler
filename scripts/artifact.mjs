// Turns dist/index.html into a page body for a claude.ai Artifact (it supplies its own skeleton).
import { readFileSync, writeFileSync } from 'node:fs';
const html = readFileSync('dist/index.html', 'utf8');
const head = html.match(/<head>([\s\S]*?)<\/head>/)[1].replace(/<meta charset[^>]*>|<meta name="viewport"[^>]*>/g, '');
const body = html.match(/<body>([\s\S]*?)<\/body>/)[1];
writeFileSync('dist/artifact.html', `${head.trim()}\n<style>:root{color-scheme:dark}</style>\n${body.trim()}\n`);
console.log('wrote dist/artifact.html');
