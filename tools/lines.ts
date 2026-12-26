/** collect every spoken line into voice/lines.json for the voice generator: `node tools/lines.ts` */
import { mkdirSync, writeFileSync } from 'node:fs';
import { allSays, voiceKey } from '../src/game/dialogue.ts';

const seen = new Map<string, { key: string; v: string; text: string; mood: string }>();
for (const s of allSays()) {
  const key = voiceKey(s.v, s.t);
  const prev = seen.get(key);
  if (prev && prev.text !== s.t) throw new Error(`two lines share the key ${key}`);
  if (!prev) seen.set(key, { key, v: s.v, text: s.t, mood: s.m });
}
mkdirSync('voice', { recursive: true });
writeFileSync('voice/lines.json', JSON.stringify([...seen.values()], null, 1) + '\n');
const chars = [...seen.values()].reduce((n, l) => n + l.text.length, 0);
console.log(`${seen.size} lines, ${chars} characters, about ${Math.round(chars / 14 / 60)} min of speech`);
