/**
 * npm run stale [-- --deck <id>] [--since <commit>]
 *
 * Lists what changed in each deck's repos since the commit the content was verified against:
 *  1. cards whose refs point at files that changed (review these)
 *  2. refs whose files were deleted or renamed
 *  3. changed files under the repo's `watch` paths that no card references (possible new behavior)
 *  4. commit subjects touching referenced or watched paths, for context
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { allRefs, c, git, loadDecks, parseArgs, symbolBlock } from './lib';
import { expandHome } from './nvim';

const { opts } = parseArgs();

for (const deck of loadDecks(opts.deck)) {
  console.log(c.bold(`\n=== deck: ${deck.id} — ${deck.manifest.title}`));
  for (const [repoName, repo] of Object.entries(deck.manifest.repos)) {
    const dir = expandHome(repo.path);
    const since = opts.since ?? repo.verifiedAgainst?.commit;
    if (!since) {
      console.log(c.yellow(`repo ${repoName}: no verifiedAgainst commit; pass --since <commit>`));
      continue;
    }
    const head = git(dir, 'rev-parse', 'HEAD');
    console.log(c.bold(`\n--- repo ${repoName} (${repo.path}) ${since.slice(0, 10)}..${head.slice(0, 10)}`));
    if (head === since) {
      console.log(c.green('No new commits since the content was verified.'));
      continue;
    }

    // name-status with rename detection: M path / D path / R100 old new
    const changes = new Map<string, string>();
    const renamed = new Map<string, string>();
    for (const line of git(dir, 'diff', '--name-status', '-M', `${since}..HEAD`).split('\n').filter(Boolean)) {
      const [status, a, b] = line.split('\t');
      changes.set(a, status[0]);
      if (status.startsWith('R') && b) {
        renamed.set(a, b);
        changes.set(b, 'A');
      }
    }

    const isThisRepo = (r: { repo?: string }) => (r.repo ?? deck.manifest.defaultRepo) === repoName;
    const fileAt = (rev: string | null, path: string): string[] | null => {
      try {
        return (rev ? git(dir, 'show', `${rev}:${path}`) : readFileSync(join(dir, path), 'utf8')).split('\n');
      } catch {
        return null;
      }
    };
    const oldFiles = new Map<string, string[] | null>();
    const newFiles = new Map<string, string[] | null>();
    const cached = (m: Map<string, string[] | null>, rev: string | null, p: string) => {
      if (!m.has(p)) m.set(p, fileAt(rev, p));
      return m.get(p)!;
    };

    // review: the referenced symbol changed (or the ref has no symbol to compare)
    // quiet: the file changed, but every referenced symbol in it is identical
    const review = new Map<string, Set<string>>();
    const quiet = new Set<string>();
    const referenced = new Set<string>();
    const gone: string[] = [];
    for (const { ref, where } of allRefs(deck)) {
      if (!isThisRepo(ref)) continue;
      referenced.add(ref.path);
      const st = changes.get(ref.path);
      if (!st) continue;
      const key = where;
      if (st === 'D' || renamed.has(ref.path)) {
        gone.push(`${key}: ${ref.path}${renamed.has(ref.path) ? ` → ${renamed.get(ref.path)}` : ' (deleted)'}`);
        continue;
      }
      let why: string | null = `${ref.path} changed`;
      if (ref.symbol) {
        const before = cached(oldFiles, since, ref.path);
        const after = cached(newFiles, null, ref.path);
        const a = before && symbolBlock(before, ref.symbol);
        const b = after && symbolBlock(after, ref.symbol);
        if (b === undefined || b === null) why = `${ref.symbol} no longer found in ${ref.path}`;
        else if (a === undefined || a === null) why = `${ref.symbol} is new in ${ref.path}`;
        else why = a === b ? null : `${ref.symbol} changed in ${ref.path}`;
      }
      if (why) {
        if (!review.has(key)) review.set(key, new Set());
        review.get(key)!.add(why);
      } else quiet.add(key);
    }
    for (const k of review.keys()) quiet.delete(k);

    console.log(c.bold(`\nCards to review (${review.size}):`));
    if (!review.size) console.log(c.dim('  none'));
    for (const [key, whys] of [...review.entries()].sort())
      console.log(`  ${key}\n${[...whys].map((f) => c.dim(`      ${f}`)).join('\n')}`);
    if (quiet.size) {
      console.log(c.bold(`\nCards whose files changed but whose referenced symbols did not (${quiet.size}):`));
      console.log(c.dim('  ' + [...quiet].sort().join(', ')));
    }

    if (gone.length) {
      console.log(c.bold(c.red(`\nRefs to moved/deleted files (${gone.length}):`)));
      for (const g of gone) console.log('  ' + g);
    }

    const watch = repo.watch ?? [];
    if (watch.length) {
      const unref = [...changes.keys()].filter(
        (p) => watch.some((w) => p.startsWith(w)) && !referenced.has(p) && !/_test\.go$|fakes\//.test(p),
      );
      console.log(c.bold(`\nChanged files under watch paths that no card references (${unref.length}):`));
      if (!unref.length) console.log(c.dim('  none'));
      for (const p of unref.sort()) console.log(`  ${changes.get(p)} ${p}`);
    }

    const paths = [...new Set([...referenced, ...watch])];
    const log = paths.length ? git(dir, 'log', '--oneline', '--no-merges', `${since}..HEAD`, '--', ...paths) : '';
    console.log(c.bold(`\nCommits touching referenced or watched paths:`));
    console.log(log ? log.split('\n').map((l) => '  ' + l).join('\n') : c.dim('  none'));
  }
}
console.log(
  c.dim(
    '\nNext: update the cards above (keep their ids), then `npm run refs -- --stamp` and `npm run validate`. See CONTENT.md.',
  ),
);
