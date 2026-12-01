// token-radar-01 entrypoint: one snapshot in, a ranked board, a static dashboard and the dossier out.
//
// The program is deliberately dull: it owns no model of its own. lib/model.ts turns the snapshot into
// a board (changing that is where the reasoning lives); this file only reads the arguments, holds the
// board to the gate's shape, lays the artefacts down in /output and, last of all, asks the vendored
// make.fun library for the dossier the judge reads.
//
// Node 22 with type stripping, no dependencies, no network. Outside the grader's container the roots
// move: --input points at a snapshot file or the directory holding snapshot.json, and --output (or
// MAKEFUN_OUTPUT_DIR) at the directory to write.

import { copyFileSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const ROOT = dirname(fileURLToPath(import.meta.url));

/** Caps the scorer enforces; dossier bytes depend on them, so they are stated once, here. */
const DOSSIER_CAPS = {
  text_max_bytes: 65_536,
  screenshots: { max: 4, max_bytes: 524_288 },
  dashboard: { max_files: 400, max_bytes: 4_194_304 },
};

/** `--flag value` or `--flag=value` out of argv, else the fallback. */
function flag(name: string, fallback: string): string {
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  if (eq !== undefined) return eq.slice(name.length + 3);
  const at = process.argv.indexOf(`--${name}`);
  if (at !== -1 && at + 1 < process.argv.length) return process.argv[at + 1] as string;
  return fallback;
}

function die(message: string): never {
  process.stderr.write(`token radar: ${message}\n`);
  process.exit(1);
}

const inputPath = flag('input', '/input');
const snapshotPath = inputPath.endsWith('.json') ? inputPath : join(inputPath, 'snapshot.json');
let raw: string;
try {
  raw = readFileSync(snapshotPath, 'utf8');
} catch {
  die(`no snapshot at ${snapshotPath}: pass --input <snapshot.json|directory>`);
}
const outDir = flag('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(raw);
const { board, radar } = buildRadar(snapshot);

// The gate's shape is checked here, not trusted: a board the scorer would refuse must fail loudly at
// build time rather than become a submission that silently scores nothing.
const refusal = boardIssue(board, snapshot);
if (refusal !== null) die(`the board would not pass the gate: ${refusal}`);

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'board.json'), JSON.stringify({ rows: board }) + '\n');
writeFileSync(join(outDir, 'data.js'), dataScript(radar));

/** Copy the plain files of one directory into the output tree; dotfiles and subdirectories stay put. */
function copyFlat(from: string, to: string): string[] {
  let entries;
  try {
    entries = readdirSync(from, { withFileTypes: true });
  } catch {
    return [];
  }
  mkdirSync(to, { recursive: true });
  const taken: string[] = [];
  for (const entry of entries) {
    if (!entry.isFile() || entry.name.startsWith('.')) continue;
    copyFileSync(join(from, entry.name), join(to, entry.name));
    taken.push(entry.name);
  }
  return taken;
}

copyFlat(join(ROOT, 'dashboard'), join(outDir, 'dashboard'));
const images = copyFlat(join(ROOT, 'screenshots'), join(outDir, 'screenshots'));

const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;
if (images.length !== 3) die(`screenshots/ holds ${images.length}: the entry shows three (board, detail, filtered)`);
for (const name of images) {
  if (!IMAGE_NAME.test(name)) die(`screenshots/${name}: a name is letters, digits and . _ -`);
  if (statSync(join(outDir, 'screenshots', name)).size > DOSSIER_CAPS.screenshots.max_bytes) {
    die(`screenshots/${name} is over ${DOSSIER_CAPS.screenshots.max_bytes} bytes`);
  }
}

// Written last: the scorer rebuilds the dossier from /output and compares the bytes.
writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, DOSSIER_CAPS));

const watch = snapshot.watchlist.length;
process.stdout.write(
  `token radar: ${snapshot.protocols.length} protocols in the snapshot, ${watch} on the watchlist; ` +
    `${board.length} rows ranked, ${radar.early_size} of them below the floor; ${radar.live_size} live peers set aside\n` +
    `token radar: wrote board.json, data.js, dashboard (${copyCount(outDir, 'dashboard')} files), ` +
    `screenshots (${images.length}) and dossier.json to ${outDir}\n`,
);

/** How many files the dashboard copy left in place, for the line above. */
function copyCount(dir: string, name: string): number {
  try {
    return readdirSync(join(dir, name), { withFileTypes: true }).filter((e) => e.isFile()).length;
  } catch {
    return 0;
  }
}
