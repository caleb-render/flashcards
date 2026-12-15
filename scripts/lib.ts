import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import type { Card, DeckManifest, Glossary, GlossaryTerm, Ref, RepoConfig, Topic } from '../src/types';

export function expandHome(p: string) {
  return p.replace(/^~(?=\/|$)/, homedir()).replace(/^\$HOME(?=\/|$)/, homedir());
}

export const ROOT = resolve(import.meta.dirname, '..');
export const DECKS_DIR = join(ROOT, 'content', 'decks');

export interface LoadedDeck {
  id: string;
  dir: string;
  manifestPath: string;
  manifest: DeckManifest & { repos: Record<string, RepoConfig & { watch?: string[] }> };
  topics: { file: string; topic: Topic }[];
  /** glossary.json, if the deck has one */
  glossary?: { file: string; data: Glossary };
}

export function parseArgs(argv = process.argv.slice(2)) {
  const flags = new Set<string>();
  const opts: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=');
      if (v !== undefined) opts[k] = v;
      else if (argv[i + 1] && !argv[i + 1].startsWith('--') && ['deck', 'since'].includes(k)) opts[k] = argv[++i];
      else flags.add(k);
    }
  }
  return { flags, opts };
}

export function loadDecks(only?: string): LoadedDeck[] {
  if (!existsSync(DECKS_DIR)) return [];
  const out: LoadedDeck[] = [];
  for (const id of readdirSync(DECKS_DIR).sort()) {
    if (only && id !== only) continue;
    const dir = join(DECKS_DIR, id);
    const manifestPath = join(dir, 'deck.json');
    if (!existsSync(manifestPath)) continue;
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    const topicsDir = join(dir, 'topics');
    const topics = existsSync(topicsDir)
      ? readdirSync(topicsDir)
          .filter((f) => f.endsWith('.json'))
          .sort()
          .map((f) => ({ file: join(topicsDir, f), topic: JSON.parse(readFileSync(join(topicsDir, f), 'utf8')) as Topic }))
      : [];
    const glossaryPath = join(dir, 'glossary.json');
    const glossary = existsSync(glossaryPath)
      ? { file: glossaryPath, data: JSON.parse(readFileSync(glossaryPath, 'utf8')) as Glossary }
      : undefined;
    out.push({ id, dir, manifestPath, manifest, topics, glossary });
  }
  if (only && !out.length) throw new Error(`no deck "${only}" under ${DECKS_DIR}`);
  return out;
}

export function writeJson(path: string, value: unknown) {
  writeFileSync(path, JSON.stringify(value, null, 2) + '\n');
}

export function repoDir(deck: LoadedDeck, ref: Pick<Ref, 'repo'>): string | undefined {
  const repo = deck.manifest.repos[ref.repo ?? deck.manifest.defaultRepo];
  return repo ? expandHome(repo.path) : undefined;
}

export function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();
}

/** Every ref in a deck with where it came from; `where` is a card id, "<topic> (topic notes)" or "glossary: <term>". */
export function* allRefs(
  deck: LoadedDeck,
): Generator<{ ref: Ref; where: string; topic?: Topic; card?: Card; term?: GlossaryTerm }> {
  for (const { topic } of deck.topics) {
    for (const ref of topic.refs ?? []) yield { ref, where: `${topic.id} (topic notes)`, topic };
    for (const card of topic.cards ?? []) for (const ref of card.refs ?? []) yield { ref, where: card.id, topic, card };
  }
  for (const term of deck.glossary?.data.terms ?? [])
    for (const ref of term.refs ?? []) yield { ref, where: `glossary: ${term.id}`, term };
}

/** Mermaid fenced blocks inside markdown. */
export function mermaidBlocks(md: string | undefined): string[] {
  if (!md) return [];
  return [...md.matchAll(/```mermaid\n([\s\S]*?)```/g)].map((m) => m[1]);
}

export const c = {
  red: (s: string) => `\x1b[31m${s}\x1b[0m`,
  yellow: (s: string) => `\x1b[33m${s}\x1b[0m`,
  green: (s: string) => `\x1b[32m${s}\x1b[0m`,
  dim: (s: string) => `\x1b[2m${s}\x1b[0m`,
  bold: (s: string) => `\x1b[1m${s}\x1b[0m`,
};

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Finds the line (1-based) that best matches a symbol: definitions first, then any mention. */
export function findSymbol(src: string[], symbol: string): number | undefined {
  const parts = symbol.split('.');
  const name = esc(parts[parts.length - 1]);
  const recv = parts.length > 1 ? esc(parts[parts.length - 2]) : null;
  const patterns: RegExp[] = [];
  if (recv) {
    patterns.push(new RegExp(`^func \\(\\w*\\s*\\*?${recv}(\\[.*?\\])?\\) ${name}\\b`));
    patterns.push(new RegExp(`^type ${recv}\\b`)); // field lookups land on the type when the field is not found
  }
  patterns.push(
    new RegExp(`^func ${name}\\b`),
    new RegExp(`^func \\([^)]*\\) ${name}\\b`),
    new RegExp(`^type ${name}\\b`),
    new RegExp(`^\\s+${name}\\s*(=|\\s+[\\w*\\[\\]]|\\()`), // const/var block entries, struct fields, interface methods
    new RegExp(`^(const|var) ${name}\\b`),
    new RegExp(`^(export )?(async )?(function|const|let|class|interface|type|enum) ${name}\\b`), // TS/JS
    new RegExp(`^\\s*(type|input|enum|interface|scalar) ${name}\\b`), // GraphQL
    new RegExp(`\\b${name}\\b`),
  );
  // With a receiver, prefer a field inside that type over the type line itself.
  if (recv) {
    const typeLine = src.findIndex((l) => new RegExp(`^type ${recv}\\b`).test(l));
    if (typeLine >= 0) {
      const method = src.findIndex((l) => patterns[0].test(l));
      if (method >= 0) return method + 1;
      for (let i = typeLine + 1; i < src.length && !/^}/.test(src[i]); i++)
        if (new RegExp(`^\\s+${name}\\b`).test(src[i])) return i + 1;
    }
  }
  for (const re of patterns) {
    const i = src.findIndex((l) => re.test(l));
    if (i >= 0) return i + 1;
  }
  // Last resort: plain substring (SQL, YAML, comments).
  const raw = parts[parts.length - 1];
  const i = src.findIndex((l) => l.includes(raw));
  return i >= 0 ? i + 1 : undefined;
}

/**
 * The text of a symbol's definition, used to tell whether the symbol itself changed:
 * - an indented line (struct field, const entry, interface method): that line
 * - a top-level declaration: up to its closing `}` or `)` at column 0, or the next
 *   top-level declaration, capped at 150 lines
 */
export function symbolBlock(src: string[], symbol: string): string | undefined {
  const line = findSymbol(src, symbol);
  if (line === undefined) return undefined;
  const start = line - 1;
  if (/^\s/.test(src[start])) return src[start].trim();
  const decl = /^(func|type|var|const|export|class|interface|enum|function)\b/;
  let end = start + 1;
  while (end < src.length && end - start < 150) {
    if (/^[})]/.test(src[end])) {
      end++;
      break;
    }
    if (decl.test(src[end])) break;
    end++;
  }
  return src.slice(start, end).join('\n');
}
