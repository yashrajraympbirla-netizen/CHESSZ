import { createRequire } from 'node:module';
import { mkdir, copyFile, readdir } from 'node:fs/promises';
import path from 'node:path';
const require = createRequire(import.meta.url);
const pkg = path.dirname(require.resolve('stockfish'));
const bin = path.join(pkg, 'bin');
const files = await readdir(bin);
const wanted = files.filter((f) => /^stockfish-19-single\.(js|wasm)$/.test(f));
if (wanted.length !== 2) {
  throw new Error(`Could not find full Stockfish 19 single-threaded files in ${bin}. Found: ${files.filter(f => f.includes('19')).join(', ')}`);
}
await mkdir('public/engine', { recursive: true });
for (const file of wanted) await copyFile(path.join(bin, file), path.join('public/engine', file));
console.log('Copied Stockfish 19 browser engine:', wanted.join(', '));
