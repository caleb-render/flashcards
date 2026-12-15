/**
 * npm run validate [-- --deck <id>]
 * Checks every deck's JSON (deck, topics, glossary) against the schema in CONTENT.md and parses every diagram with pele.
 */
import { parse as peleParse } from 'pele';
import { c, loadDecks, mermaidBlocks, parseArgs } from './lib';
import { buildMatcher, isIdentifier, termsIn } from '../src/glossaryMatch';
import type { Card, Ref } from '../src/types';

const { opts } = parseArgs();
const errors: string[] = [];
const warnings: string[] = [];
let cardCount = 0;
let diagramCount = 0;

const LEVELS = ['high', 'low', 'interaction'];
const TOPIC_LEVELS = ['high', 'low', 'mixed'];
const TYPES = ['qa', 'mcq', 'tf', 'cloze', 'order'];

const isStr = (v: unknown) => typeof v === 'string' && v.trim().length > 0;

function checkDiagram(where: string, src: string) {
  diagramCount++;
  try {
    peleParse(src.trim());
  } catch (e) {
    errors.push(`${where}: diagram does not parse: ${e instanceof Error ? e.message : String(e)}`);
  }
}

for (const deck of loadDecks(opts.deck)) {
  const m = deck.manifest;
  const D = `${deck.id}/deck.json`;
  if (!isStr(m.title)) errors.push(`${D}: missing title`);
  if (!m.repos || typeof m.repos !== 'object' || !Object.keys(m.repos).length) errors.push(`${D}: needs at least one repo`);
  else {
    for (const [name, r] of Object.entries(m.repos)) if (!isStr(r.path)) errors.push(`${D}: repos.${name}.path missing`);
    if (!m.repos[m.defaultRepo]) errors.push(`${D}: defaultRepo "${m.defaultRepo}" is not in repos`);
  }
  if (!Array.isArray(m.topics)) errors.push(`${D}: topics must be an array`);
  const fileIds = new Set(deck.topics.map((t) => t.file.split('/').pop()!.replace(/\.json$/, '')));
  for (const t of m.topics ?? []) if (!fileIds.has(t)) errors.push(`${D}: topic "${t}" has no topics/${t}.json`);
  for (const f of fileIds) if (!m.topics?.includes(f)) warnings.push(`${D}: topics/${f}.json is not listed in topics, so the app ignores it`);

  const checkRefs = (where: string, refs: Ref[] | undefined) => {
    if (refs === undefined) return;
    if (!Array.isArray(refs)) return errors.push(`${where}: refs must be an array`);
    refs.forEach((r, i) => {
      if (!isStr(r.path)) errors.push(`${where}: refs[${i}].path missing`);
      if (r.repo && !m.repos?.[r.repo]) errors.push(`${where}: refs[${i}].repo "${r.repo}" is not in deck repos`);
      if (r.path?.startsWith('/')) errors.push(`${where}: refs[${i}].path must be relative to the repo root`);
    });
  };

  const seen = new Set<string>();
  for (const { file, topic } of deck.topics) {
    const fid = file.split('/').pop()!.replace(/\.json$/, '');
    const T = `${deck.id}/topics/${fid}.json`;
    if (topic.id !== fid) errors.push(`${T}: id "${topic.id}" must match the filename`);
    if (!isStr(topic.title)) errors.push(`${T}: missing title`);
    if (!isStr(topic.summary)) errors.push(`${T}: missing summary`);
    if (!TOPIC_LEVELS.includes(topic.level)) errors.push(`${T}: level must be one of ${TOPIC_LEVELS.join('|')}`);
    if (topic.diagram) checkDiagram(`${T} (topic diagram)`, topic.diagram);
    mermaidBlocks(topic.summary).forEach((b) => checkDiagram(`${T} (summary)`, b));
    checkRefs(T, topic.refs);
    if (!Array.isArray(topic.cards) || !topic.cards.length) {
      errors.push(`${T}: cards must be a non-empty array`);
      continue;
    }
    for (const [i, card] of (topic.cards as Card[]).entries()) {
      cardCount++;
      const C = `${T} card[${i}]${card.id ? ` ${card.id}` : ''}`;
      if (!isStr(card.id)) errors.push(`${C}: missing id`);
      else {
        if (seen.has(card.id)) errors.push(`${C}: duplicate id`);
        seen.add(card.id);
        if (!card.id.startsWith(`${fid}/`)) warnings.push(`${C}: id should start with "${fid}/"`);
      }
      if (!LEVELS.includes(card.level)) errors.push(`${C}: level must be one of ${LEVELS.join('|')}`);
      if (!TYPES.includes(card.type)) {
        errors.push(`${C}: type must be one of ${TYPES.join('|')}`);
        continue;
      }
      if (card.diagram) checkDiagram(C, card.diagram);
      mermaidBlocks(card.explanation).forEach((b) => checkDiagram(`${C} (explanation)`, b));
      checkRefs(C, card.refs);
      if (!card.refs?.length) warnings.push(`${C}: no refs`);
      // Cards test behavior. Specific instances (commit SHAs, ticket, incident,
      // PR and migration numbers) and history ("why did X change", "used to")
      // are evidence nobody recalls, so they belong in no card text.
      const f = card as Partial<
        Record<'prompt' | 'answer' | 'statement' | 'text' | 'explanation', string> & Record<'choices' | 'items', string[]>
      >;
      const question = [f.prompt, f.statement, f.text].filter(isStr).join('\n');
      const all = [question, f.answer, f.explanation, ...(f.choices ?? []), ...(f.items ?? [])].filter(isStr).join('\n');
      const instance =
        [...all.matchAll(/\b[0-9a-f]{7,40}\b/g)].find((m) => /\d/.test(m[0]) && /[a-f]/.test(m[0])) ??
        all.match(/\b[A-Z]{2,}-\d+\b|\bPR #?\d+|#\d{3,}|\b0\d{4}\b|\bmigration \d+/i);
      if (instance) warnings.push(`${C}: "${instance[0]}" looks like a commit, ticket, PR or migration number`);
      const history = question.match(/\b(why did|what did \S+ (add|change|fix)|used to|no longer|now that|before the (fix|change|rename)|was changed|were changed)\b/i);
      if (history) warnings.push(`${C}: "${history[0]}" asks about history; ask what the code does now`);
      switch (card.type) {
        case 'qa':
          if (!isStr(card.prompt) || !isStr(card.answer)) errors.push(`${C}: qa needs prompt and answer`);
          mermaidBlocks(card.answer).forEach((b) => checkDiagram(`${C} (answer)`, b));
          break;
        case 'mcq':
          if (!isStr(card.prompt)) errors.push(`${C}: mcq needs prompt`);
          if (!Array.isArray(card.choices) || card.choices.length < 2) errors.push(`${C}: mcq needs 2+ choices`);
          else if (!Array.isArray(card.correct) || !card.correct.length)
            errors.push(`${C}: mcq needs correct (array of indexes)`);
          else if (card.correct.some((k) => !Number.isInteger(k) || k < 0 || k >= card.choices.length))
            errors.push(`${C}: mcq correct index out of range`);
          else if (new Set(card.choices).size !== card.choices.length) errors.push(`${C}: mcq has duplicate choices`);
          break;
        case 'tf':
          if (!isStr(card.statement)) errors.push(`${C}: tf needs statement`);
          if (typeof card.correct !== 'boolean') errors.push(`${C}: tf correct must be a boolean`);
          break;
        case 'cloze': {
          if (!isStr(card.text)) {
            errors.push(`${C}: cloze needs text`);
            break;
          }
          const blanks = [...card.text.matchAll(/\{\{(.+?)\}\}/g)];
          if (!blanks.length) errors.push(`${C}: cloze has no {{blanks}}`);
          if (blanks.length > 4) warnings.push(`${C}: ${blanks.length} blanks is a lot`);
          for (const b of blanks) if (b[1].length > 60) warnings.push(`${C}: long blank "${b[1].slice(0, 30)}…"`);
          break;
        }
        case 'order':
          if (!isStr(card.prompt)) errors.push(`${C}: order needs prompt`);
          if (!Array.isArray(card.items) || card.items.length < 3) errors.push(`${C}: order needs 3+ items`);
          else if (new Set(card.items).size !== card.items.length) errors.push(`${C}: order items must be unique`);
          break;
      }
    }
  }
  // glossary.json
  if (deck.glossary) {
    const G = `${deck.id}/glossary.json`;
    const terms = deck.glossary.data.terms;
    if (!Array.isArray(terms)) errors.push(`${G}: terms must be an array`);
    else {
      const ids = new Set<string>();
      const owner = new Map<string, string>(); // matched string -> term id
      for (const [i, t] of terms.entries()) {
        const W = `${G} terms[${i}]${t.id ? ` ${t.id}` : ''}`;
        if (!isStr(t.id) || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(t.id)) errors.push(`${W}: id must be kebab-case`);
        else if (ids.has(t.id)) errors.push(`${W}: duplicate id`);
        ids.add(t.id);
        if (!isStr(t.term)) errors.push(`${W}: missing term`);
        if (!isStr(t.definition)) errors.push(`${W}: missing definition`);
        else if (t.definition.length > 400) warnings.push(`${W}: definition is ${t.definition.length} chars; keep tooltips short`);
        if (t.aliases !== undefined && (!Array.isArray(t.aliases) || !t.aliases.every(isStr)))
          errors.push(`${W}: aliases must be an array of strings`);
        for (const s of [t.term, ...(t.aliases ?? [])].filter(isStr)) {
          const key = isIdentifier(s) ? s : s.toLowerCase();
          const prev = owner.get(key);
          if (prev && prev !== t.id) errors.push(`${W}: "${s}" is also a term or alias of ${prev}`);
          owner.set(key, t.id);
        }
        checkRefs(W, t.refs);
      }
      // Terms that never appear in the deck never show a tooltip.
      const matcher = buildMatcher(terms);
      if (matcher) {
        const text = deck.topics
          .flatMap(({ topic }) => [topic.summary, ...topic.cards.map((card) => JSON.stringify(card))])
          .join('\n');
        const used = termsIn(matcher, text);
        for (const t of terms) if (!used.has(t.id)) warnings.push(`${G}: "${t.term}" does not appear in any card or note`);
      }
    }
  }
}

for (const w of warnings) console.log(c.yellow('warn  ') + w);
for (const e of errors) console.log(c.red('error ') + e);
console.log(
  `\n${cardCount} cards, ${diagramCount} diagrams: ` +
    (errors.length ? c.red(`${errors.length} error(s)`) : c.green('no errors')) +
    `, ${warnings.length} warning(s)`,
);
process.exit(errors.length ? 1 : 0);
