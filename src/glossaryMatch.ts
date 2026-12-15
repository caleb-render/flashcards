import type { GlossaryTerm } from './types';

/*
 * Matching rules (documented in CONTENT.md):
 * - An identifier (no spaces, and an uppercase letter after the first character, or a `_` or `.`)
 *   matches case-sensitively as a whole word, so `ReadingList` does not match inside `ReadingListLink`.
 * - Anything else matches case-insensitively as a whole phrase, with an optional plural `s`/`es`,
 *   so "Reading List" also matches "reading lists".
 * - Only the first mention of each term in a block of text is marked, to keep cards readable.
 */

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function isIdentifier(s: string) {
  return !/\s/.test(s) && (/^.+[A-Z]/.test(s) || /[_.]/.test(s));
}

export interface Matcher {
  /** Finds the next mention at or after `from`; longest match wins on ties. */
  next(text: string, from: number): { index: number; length: number; id: string } | null;
}

export function buildMatcher(terms: GlossaryTerm[]): Matcher | null {
  const exact: { s: string; id: string }[] = [];
  const loose: { s: string; id: string }[] = [];
  for (const t of terms)
    for (const s of [t.term, ...(t.aliases ?? [])]) (isIdentifier(s) ? exact : loose).push({ s, id: t.id });
  if (!exact.length && !loose.length) return null;
  // Longest first so the alternation prefers "reading list link" over "reading list".
  const byLen = (a: { s: string }, b: { s: string }) => b.s.length - a.s.length;
  exact.sort(byLen);
  loose.sort(byLen);
  const B = '(?<![\\w])';
  const E = '(?![\\w])';
  const group = (xs: { s: string }[], plural: boolean) =>
    xs.map((x) => `(${esc(x.s).replace(/\s+/g, '\\s+')}${plural ? '(?:e?s)?' : ''})`).join('|');
  const reExact = exact.length ? new RegExp(`${B}(?:${group(exact, false)})${E}`, 'g') : null;
  const reLoose = loose.length ? new RegExp(`${B}(?:${group(loose, true)})${E}`, 'gi') : null;
  const find = (re: RegExp | null, list: { s: string; id: string }[], text: string, from: number) => {
    if (!re) return null;
    re.lastIndex = from;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      const g = m.slice(1).findIndex((x) => x !== undefined);
      // A loose word like "readinglist" must not claim CamelCase code such as `ReadingLists`.
      if (re === reLoose && isIdentifier(m[0]) && !m[0].startsWith(list[g].s)) {
        re.lastIndex = m.index + 1;
        continue;
      }
      return { index: m.index, length: m[0].length, id: list[g].id };
    }
    return null;
  };
  return {
    next(text, from) {
      const a = find(reExact, exact, text, from);
      const b = find(reLoose, loose, text, from);
      if (!a || !b) return a ?? b;
      if (a.index !== b.index) return a.index < b.index ? a : b;
      return a.length >= b.length ? a : b;
    },
  };
}

/** Ids of the terms a piece of text mentions. */
export function termsIn(matcher: Matcher, text: string): Set<string> {
  const ids = new Set<string>();
  for (let m = matcher.next(text, 0); m; m = matcher.next(text, m.index + m.length)) ids.add(m.id);
  return ids;
}
