/**
 * npm run refresh [-- --deck <id>] [--stamp]
 *
 * One command for keeping a deck in step with its repos. Runs, in order:
 *  1. stale     what changed since the deck was verified, and which cards to review
 *  2. refs      re-resolve every ref's line number from its symbol (writes the JSON)
 *  3. validate  schema, glossary and diagrams
 *
 * --stamp also records each repo's current HEAD as `verifiedAgainst`. Only pass it once the
 * cards `stale` listed have been reviewed: stamping moves the baseline, so the next `stale`
 * run would no longer list them.
 */
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { c, parseArgs, ROOT } from './lib';

const { flags, opts } = parseArgs();
const deckArgs = opts.deck ? ['--deck', opts.deck] : [];

function step(title: string, script: string, args: string[]): number {
  console.log(c.bold(`\n━━━ ${title} ━━━`));
  const res = spawnSync(process.execPath, [join(ROOT, 'node_modules/tsx/dist/cli.mjs'), join(ROOT, 'scripts', script), ...args], {
    stdio: 'inherit',
    cwd: ROOT,
  });
  return res.status ?? 1;
}

const results = [
  { name: 'stale', code: step('1/3 What changed since the deck was verified (npm run stale)', 'stale.ts', deckArgs) },
  {
    name: 'refs',
    code: step(
      `2/3 Re-resolving ref line numbers${flags.has('stamp') ? ' and stamping HEAD' : ''} (npm run refs)`,
      'refs.ts',
      [...deckArgs, ...(flags.has('stamp') ? ['--stamp'] : [])],
    ),
  },
  { name: 'validate', code: step('3/3 Validating content (npm run validate)', 'validate.ts', deckArgs) },
];

console.log(c.bold('\n━━━ Summary ━━━'));
for (const r of results) console.log(`  ${r.code === 0 ? c.green('ok    ') : c.red('failed')} ${r.name}`);
const failed = results.some((r) => r.code !== 0);
if (flags.has('stamp')) {
  console.log(c.dim('\nStamped: the deck is now marked verified against each repo\'s current HEAD.'));
} else {
  console.log(
    c.dim(
      '\nLine numbers are up to date. Review the cards listed under "Cards to review" (keep their ids),\n' +
        'then run `npm run refresh -- --stamp` to mark the deck verified against HEAD.',
    ),
  );
}
process.exit(failed ? 1 : 0);
