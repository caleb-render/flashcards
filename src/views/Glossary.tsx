import { useEffect, useMemo, useState } from 'react';
import { Markdown } from '../components/Markdown';
import { RefList } from '../components/RefList';
import { GlossaryScope } from '../glossary';
import { buildMatcher, termsIn } from '../glossaryMatch';
import { href } from '../router';
import type { Card, Deck } from '../types';

function cardText(c: Card): string {
  const parts: (string | undefined)[] = [c.explanation];
  switch (c.type) {
    case 'qa':
      parts.push(c.prompt, c.answer);
      break;
    case 'mcq':
      parts.push(c.prompt, ...c.choices);
      break;
    case 'tf':
      parts.push(c.statement);
      break;
    case 'cloze':
      parts.push(c.text.replace(/\{\{(.+?)\}\}/g, '$1'));
      break;
    case 'order':
      parts.push(c.prompt, ...c.items);
      break;
  }
  return parts.filter(Boolean).join('\n');
}

export function Glossary({ deck, focus }: { deck: Deck; focus?: string }) {
  const [q, setQ] = useState('');
  const terms = useMemo(() => [...deck.glossary].sort((a, b) => a.term.localeCompare(b.term)), [deck]);

  // Card ids that mention each term, for "Study the N cards that use it".
  const usage = useMemo(() => {
    const matcher = buildMatcher(deck.glossary);
    const out = new Map<string, string[]>();
    if (!matcher) return out;
    for (const dc of deck.cards)
      for (const id of termsIn(matcher, cardText(dc.card))) out.set(id, [...(out.get(id) ?? []), dc.card.id]);
    return out;
  }, [deck]);

  useEffect(() => {
    if (focus) document.getElementById(`term-${focus}`)?.scrollIntoView({ block: 'center' });
  }, [focus]);

  const needle = q.trim().toLowerCase();
  const shown = needle
    ? terms.filter((t) =>
        [t.term, ...(t.aliases ?? []), t.definition].some((s) => s.toLowerCase().includes(needle)),
      )
    : terms;

  if (!terms.length)
    return (
      <div className="page">
        <h1>Glossary</h1>
        <p className="muted">
          This deck has no glossary yet. Add <code>content/decks/{deck.id}/glossary.json</code> (see CONTENT.md).
        </p>
      </div>
    );

  return (
    <div className="page glossary">
      <h1>Glossary</h1>
      <p className="muted">
        {terms.length} terms. Terms are underlined in notes and cards; hover one to see its definition. Test questions
        don't show them, so they can't give an answer away.
      </p>
      <input
        className="gloss-search"
        type="search"
        placeholder="Filter terms…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        autoFocus
      />
      <dl className="gloss-list">
        {shown.map((t) => {
          const used = usage.get(t.id) ?? [];
          return (
            <div key={t.id} id={`term-${t.id}`} className={`gloss-entry ${focus === t.id ? 'focus' : ''}`}>
              <dt>
                <strong>{t.term}</strong>
                {t.aliases?.map((a) => (
                  <span key={a} className="chip chip-muted">
                    {a}
                  </span>
                ))}
              </dt>
              <dd>
                <GlossaryScope exclude={t.id}>
                  <Markdown>{t.definition}</Markdown>
                </GlossaryScope>
                {t.refs?.length ? <RefList deckId={deck.id} refs={t.refs} /> : null}
                {used.length > 0 && (
                  <a className="small" href={href(['d', deck.id, 'study'], { mode: 'keys', keys: used.join(',') })}>
                    Study the {used.length} card{used.length === 1 ? '' : 's'} that use it →
                  </a>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
      {!shown.length && <p className="muted">No terms match "{q}".</p>}
    </div>
  );
}
