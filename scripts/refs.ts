/**
 * npm run refs [-- --deck <id>] [--check] [--stamp]
 *
 * Re-resolves every ref's `line` from its `symbol` against the local checkout and writes the
 * topic files back. Reports refs whose file or symbol no longer exists.
 *   --check  report only, do not write
 *   --stamp  also set each repo's verifiedAgainst to its current HEAD
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { allRefs, c, findSymbol, git, loadDecks, parseArgs, repoDir, writeJson } from './lib';
import { expandHome } from './nvim';

const { flags, opts } = parseArgs();
const write = !flags.has('check');

const fileCache = new Map<string, string[] | null>();
function lines(path: string): string[] | null {
  if (!fileCache.has(path)) fileCache.set(path, existsSync(path) ? readFileSync(path, 'utf8').split('\n') : null);
  return fileCache.get(path)!;
}

let total = 0;
let moved = 0;
const missingFiles: string[] = [];
const missingSymbols: string[] = [];

for (const deck of loadDecks(opts.deck)) {
  for (const { ref, where: w } of allRefs(deck)) {
    total++;
    const where = `${deck.id}/${w}`;
    const dir = repoDir(deck, ref);
    if (!dir) {
      missingFiles.push(`${where}: unknown repo "${ref.repo}"`);
      continue;
    }
    const src = lines(join(dir, ref.path));
    if (!src) {
      missingFiles.push(`${where}: ${ref.path}`);
      continue;
    }
    if (!ref.symbol) continue;
    const line = findSymbol(src, ref.symbol);
    if (line === undefined) {
      missingSymbols.push(`${where}: ${ref.symbol} not in ${ref.path}`);
      continue;
    }
    if (ref.line !== line) {
      moved++;
      ref.line = line;
    }
  }

  if (write) {
    for (const { file, topic } of deck.topics) writeJson(file, topic);
    if (deck.glossary) writeJson(deck.glossary.file, deck.glossary.data);
    if (flags.has('stamp')) {
      for (const [name, repo] of Object.entries(deck.manifest.repos)) {
        const commit = git(expandHome(repo.path), 'rev-parse', 'HEAD');
        const date = git(expandHome(repo.path), 'log', '-1', '--format=%cs', 'HEAD');
        repo.verifiedAgainst = { commit, date };
        console.log(`${deck.id}: stamped ${name} at ${commit.slice(0, 10)} (${date})`);
      }
      writeJson(deck.manifestPath, deck.manifest);
    }
  }
}

for (const m of missingFiles) console.log(c.red('missing file   ') + m);
for (const m of missingSymbols) console.log(c.yellow('missing symbol ') + m);
console.log(
  `\n${total} refs, ${moved} line number(s) ${write ? 'updated' : 'out of date'}, ` +
    `${missingFiles.length} missing file(s), ${missingSymbols.length} missing symbol(s)`,
);
process.exit(missingFiles.length ? 1 : 0);
