import { useState } from 'react';
import { CardAnswerPreview } from '../components/CardView';
import { Markdown } from '../components/Markdown';
import { Mermaid } from '../components/Mermaid';
import { RefList } from '../components/RefList';
import { isChanged, status, useProgress } from '../progress';
import { href } from '../router';
import type { Deck, Level } from '../types';
import { LEVEL_LABEL } from '../types';

function promptOf(c: Deck['cards'][number]['card']): string {
  switch (c.type) {
    case 'tf':
      return c.statement;
    case 'cloze':
      return c.text.replace(/\{\{(.+?)\}\}/g, '＿＿＿');
    default:
      return c.prompt;
  }
}

export function Notes({ deck, topicId }: { deck: Deck; topicId: string }) {
  const idx = deck.topicList.findIndex((t) => t.id === topicId);
  const topic = deck.topicList[idx];
  const progress = useProgress();
  const [level, setLevel] = useState<Level | 'all'>('all');
  const [expandAll, setExpandAll] = useState(false);
  if (!topic) return <div className="page">Unknown topic "{topicId}"</div>;
  const prev = deck.topicList[idx - 1];
  const next = deck.topicList[idx + 1];
  const cards = deck.cards.filter((c) => c.topicId === topic.id && (level === 'all' || c.card.level === level));

  return (
    <div className="page notes">
      <nav className="topic-nav">
        {deck.topicList.map((t, i) => (
          <a key={t.id} href={href(['d', deck.id, 'notes', t.id])} className={t.id === topic.id ? 'active' : ''}>
            {i + 1}. {t.title}
          </a>
        ))}
      </nav>
      <article>
        <h1>{topic.title}</h1>
        <div className="hero-actions">
          <a className="btn primary" href={href(['d', deck.id, 'study'], { topics: topic.id, mode: 'due' })}>
            Study this topic
          </a>
          <a className="btn" href={href(['d', deck.id, 'study'], { topics: topic.id, mode: 'all' })}>
            Cram all {deck.cards.filter((c) => c.topicId === topic.id).length}
          </a>
          <a className="btn" href={href(['d', deck.id, 'test'], { topics: topic.id })}>
            Test this topic
          </a>
        </div>
        <Markdown>{topic.summary}</Markdown>
        {topic.diagram && <Mermaid code={topic.diagram} />}
        <RefList deckId={deck.id} refs={topic.refs} />

        <h2 className="cards-h">
          Cards
          <span className="filters">
            {(['all', 'high', 'interaction', 'low'] as const).map((l) => (
              <button key={l} className={`pill ${level === l ? 'on' : ''}`} onClick={() => setLevel(l)}>
                {l === 'all' ? 'All' : LEVEL_LABEL[l]}
              </button>
            ))}
            <button className="pill" onClick={() => setExpandAll(!expandAll)}>
              {expandAll ? 'Collapse all' : 'Expand all'}
            </button>
          </span>
        </h2>
        <div className="card-list">
          {cards.map((dc) => {
            const s = progress.cards[dc.key];
            return (
              <details key={dc.key + String(expandAll)} open={expandAll} className="card-item">
                <summary>
                  <span className={`dot dot-${status(s)}`} title={status(s)} />
                  <span className="card-item-prompt">
                    <Markdown inline>{promptOf(dc.card)}</Markdown>
                  </span>
                  {isChanged(dc, s) && <span className="chip chip-warn">Updated</span>}
                </summary>
                <CardAnswerPreview dc={dc} />
              </details>
            );
          })}
        </div>

        <div className="pager">
          {prev ? <a href={href(['d', deck.id, 'notes', prev.id])}>← {prev.title}</a> : <span />}
          {next ? <a href={href(['d', deck.id, 'notes', next.id])}>{next.title} →</a> : <span />}
        </div>
      </article>
    </div>
  );
}
