// main.ts — hands the Apex Drift entry in: copies game/ and screenshots/
// from this repository into the output directory and writes
// /output/dossier.json with buildDossier from vendor/makefun-game.ts.
// Run: mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// (Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output.)
// Erasable TypeScript, Node 22 only: `node main.ts`, no flags, no install.
import { cpSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)));
const outDir = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

// Start from an empty output directory so a stale file from an earlier
// run can never leak into the hand-in. Clear only the entries INSIDE
// outDir — never outDir itself: in the grader /output is a mount point
// the program may write into but not remove (rmSync on it throws EACCES
// and the run exits 1).
mkdirSync(outDir, { recursive: true });
for (const entry of readdirSync(outDir)) {
  rmSync(join(outDir, entry), { recursive: true, force: true });
}

// The playable game (static files only) and its screenshots.
cpSync(join(repoRoot, 'game'), join(outDir, 'game'), { recursive: true });
cpSync(join(repoRoot, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });

// The dossier: the scorer rebuilds it from the same game/ and screenshots/
// with these same caps and requires byte equality, so the caps here must
// match the bounty's gate (game_max_files 993, not 1000 — the grader caps
// /output itself at 1000 entries and game/ counts alongside its entries).
const dossier = buildDossier(outDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});
writeFileSync(join(outDir, 'dossier.json'), dossier);

console.log(`Apex Drift handed in to ${outDir} (dossier.json: ${dossier.length} bytes)`);
