import type { Element, ElementContent, Root, Text } from 'hast';
import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import ReactMarkdown, { type Components, type Options } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { href } from './router';
import { buildMatcher, type Matcher } from './glossaryMatch';
import type { Deck, GlossaryTerm } from './types';

/** Elements whose text is never marked. */
const SKIP = new Set(['a', 'pre', 'button', 'script', 'style']);

/** Rehype plugin: wraps the first mention of each term in `<span data-gloss="id">`. */
function rehypeGlossary(options: { matcher: Matcher; exclude?: string }) {
  return (tree: Root) => {
    const seen = new Set<string>(options.exclude ? [options.exclude] : []);
    const visit = (node: Root | Element) => {
      const out: (Root['children'][number] | ElementContent)[] = [];
      for (const child of node.children) {
        if (child.type === 'element') {
          if (!SKIP.has(child.tagName) && !child.properties?.dataGloss) visit(child);
          out.push(child);
        } else if (child.type === 'text') {
          out.push(...split(child, options.matcher, seen));
        } else out.push(child);
      }
      node.children = out as typeof node.children;
    };
    visit(tree);
  };
}

function split(node: Text, matcher: Matcher, seen: Set<string>): ElementContent[] {
  const text = node.value;
  const out: ElementContent[] = [];
  let pos = 0;
  let from = 0;
  for (let m = matcher.next(text, from); m; m = matcher.next(text, from)) {
    from = m.index + m.length;
    if (seen.has(m.id)) continue;
    seen.add(m.id);
    if (m.index > pos) out.push({ type: 'text', value: text.slice(pos, m.index) });
    out.push({
      type: 'element',
      tagName: 'span',
      properties: { dataGloss: m.id },
      children: [{ type: 'text', value: text.slice(m.index, from) }],
    });
    pos = from;
  }
  if (!out.length) return [node];
  if (pos < text.length) out.push({ type: 'text', value: text.slice(pos) });
  return out;
}

interface GlossaryState {
  deckId: string;
  byId: Map<string, GlossaryTerm>;
  matcher: Matcher | null;
  enabled: boolean;
  exclude?: string;
}

const Ctx = createContext<GlossaryState | null>(null);

export function GlossaryProvider({ deck, children }: { deck: Deck; children: ReactNode }) {
  const value = useMemo<GlossaryState>(
    () => ({
      deckId: deck.id,
      byId: new Map(deck.glossary.map((t) => [t.id, t])),
      matcher: buildMatcher(deck.glossary),
      enabled: true,
    }),
    [deck],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Turns tooltips on or off for a subtree (e.g. off on Test questions), or skips one term (its own glossary entry). */
export function GlossaryScope({ enabled, exclude, children }: { enabled?: boolean; exclude?: string; children: ReactNode }) {
  const parent = useContext(Ctx);
  const value = useMemo(
    () => (parent ? { ...parent, enabled: enabled ?? parent.enabled, exclude: exclude ?? parent.exclude } : null),
    [parent, enabled, exclude],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useGlossary() {
  return useContext(Ctx);
}

/** Extra react-markdown props that mark glossary terms; empty when there is no glossary or it is off. */
export function useGlossaryMarkdown(): { rehypePlugins: NonNullable<Options['rehypePlugins']>; components: Components } {
  const g = useContext(Ctx);
  return useMemo(() => {
    if (!g?.enabled || !g.matcher) return { rehypePlugins: [], components: {} };
    return {
      rehypePlugins: [[rehypeGlossary, { matcher: g.matcher, exclude: g.exclude }]],
      components: {
        span: ({ node, children, ...props }) => {
          const id = node?.properties?.dataGloss;
          const term = typeof id === 'string' ? g.byId.get(id) : undefined;
          if (!term) return <span {...props}>{children}</span>;
          return (
            <GlossTerm term={term} deckId={g.deckId}>
              {children}
            </GlossTerm>
          );
        },
      },
    };
  }, [g]);
}

const HIDE_DELAY = 150;

function GlossTerm({ term, deckId, children }: { term: GlossaryTerm; deckId: string; children: ReactNode }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const show = () => {
    window.clearTimeout(timer.current);
    setOpen(true);
  };
  const hide = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(false), HIDE_DELAY);
  };
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <span ref={anchor} className="gloss" onMouseEnter={show} onMouseLeave={hide}>
        {children}
      </span>
      {open &&
        anchor.current &&
        createPortal(
          <GlossTip
            anchor={anchor.current}
            term={term}
            deckId={deckId}
            onEnter={show}
            onLeave={hide}
            onClose={close}
          />,
          document.body,
        )}
    </>
  );
}

function GlossTip({
  anchor,
  term,
  deckId,
  onEnter,
  onLeave,
  onClose,
}: {
  anchor: HTMLElement;
  term: GlossaryTerm;
  deckId: string;
  onEnter: () => void;
  onLeave: () => void;
  onClose: () => void;
}) {
  const tip = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  useLayoutEffect(() => {
    const a = anchor.getBoundingClientRect();
    const t = tip.current!.getBoundingClientRect();
    const gap = 6;
    const below = a.bottom + gap + t.height <= window.innerHeight || a.top - gap - t.height < 0;
    const top = below ? a.bottom + gap : a.top - gap - t.height;
    const left = Math.max(8, Math.min(a.left, window.innerWidth - t.width - 8));
    setPos({ top, left });
    const close = () => onClose();
    window.addEventListener('scroll', close, { capture: true, once: true });
    return () => window.removeEventListener('scroll', close, { capture: true });
  }, [anchor, onClose]);
  return (
    <div
      ref={tip}
      className="gloss-tip"
      role="tooltip"
      style={pos ? { top: pos.top, left: pos.left } : { top: 0, left: 0, visibility: 'hidden' }}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
    >
      <div className="gloss-tip-head">
        <strong>{term.term}</strong>
        <a href={href(['d', deckId, 'glossary'], { term: term.id })} onClick={onClose}>
          Glossary →
        </a>
      </div>
      <div className="md">
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{term.definition}</ReactMarkdown>
      </div>
    </div>
  );
}
