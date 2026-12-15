import { useRef } from 'react';
import { contentProblems, decks } from '../content';
import { exportProgress, importProgress, isDue, resetProgress, status, useProgress, type CardStatus } from '../progress';
import { href } from '../router';
import type { Deck, DeckCard } from '../types';

type Counts = Record<CardStatus, number> & { due: number; total: number; changed: number };

export function useCounts(cards: DeckCard[]): Counts {
  const progress = useProgress();
  const now = Date.now();
  const c: Counts = { new: 0, learning: 0, review: 0, mature: 0, due: 0, total: cards.length, changed: 0 };
  for (const dc of cards) {
    const s = progress.cards[dc.key];
    c[status(s)]++;
    if (isDue(s, now)) c.due++;
    if (s && s.reviews > 0 && s.hash !== dc.hash) c.changed++;
  }
  return c;
}

export function ProgressBar({ counts }: { counts: Counts }) {
  const pct = (n: number) => `${(n / Math.max(1, counts.total)) * 100}%`;
  return (
    <div
      className="pbar"
      title={`${counts.new} new · ${counts.learning} learning · ${counts.review} review · ${counts.mature} mature`}
    >
      <span className="pbar-learning" style={{ width: pct(counts.learning) }} />
      <span className="pbar-review" style={{ width: pct(counts.review) }} />
      <span className="pbar-mature" style={{ width: pct(counts.mature) }} />
    </div>
  );
}

function Problems() {
  if (!contentProblems.length) return null;
  return (
    <div className="problems">
      <strong>Content problems</strong>
      <ul>
        {contentProblems.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
    </div>
  );
}

export function DeckList() {
  return (
    <div className="page">
      <h1>Decks</h1>
      <Problems />
      <div className="deck-grid">
        {decks.map((d) => (
          <DeckTile key={d.id} deck={d} />
        ))}
        {!decks.length && <p>No decks found under content/decks/.</p>}
      </div>
      <ProgressTools />
    </div>
  );
}

function DeckTile({ deck }: { deck: Deck }) {
  const counts = useCounts(deck.cards);
  return (
    <a className="deck-tile" href={href(['d', deck.id])}>
      <h2>{deck.title}</h2>
      {deck.description && <p className="muted">{deck.description}</p>}
      <ProgressBar counts={counts} />
      <div className="muted small">
        {deck.topicList.length} topics · {counts.total} cards · {counts.due} due · {counts.new} new
      </div>
    </a>
  );
}

export function DeckHome({ deck }: { deck: Deck }) {
  const counts = useCounts(deck.cards);
  const progress = useProgress();
  const tests = progress.tests.filter((t) => t.deckId === deck.id);
  const lastTest = tests[tests.length - 1];
  const repo = deck.repos[deck.defaultRepo];

  return (
    <div className="page">
      <h1>{deck.title}</h1>
      {deck.description && <p className="muted">{deck.description}</p>}
      <Problems />
      <div className="muted small">
        {Object.entries(deck.repos).map(([name, r]) => (
          <span key={name} className="repo-line">
            <code>{name}</code> {r.path}
            {r.verifiedAgainst && (
              <>
                {' '}
                · verified against <code>{r.verifiedAgainst.commit.slice(0, 10)}</code> ({r.verifiedAgainst.date})
              </>
            )}
          </span>
        ))}
        {!repo && <span className="bad-text">defaultRepo "{deck.defaultRepo}" is not in repos</span>}
      </div>

      <div className="hero">
        <div className="stats">
          <Stat n={counts.due} label="due" accent />
          <Stat n={counts.new} label="new" />
          <Stat n={counts.learning} label="learning" />
          <Stat n={counts.review} label="review" />
          <Stat n={counts.mature} label="mature" />
          {lastTest && <Stat n={Math.round((lastTest.correct / lastTest.total) * 100)} label="last test %" />}
        </div>
        <ProgressBar counts={counts} />
        <div className="hero-actions">
          <a className="btn primary" href={href(['d', deck.id, 'study'], { mode: 'due' })}>
            Study{counts.due || counts.new ? ` · ${counts.due} due, ${Math.min(counts.new, 20)} new` : ''}
          </a>
          <a className="btn" href={href(['d', deck.id, 'study'], { mode: 'all', order: 'random' })} title="Every card in every topic, in random order">
            Cram all · {deck.cards.length}
          </a>
          <a className="btn" href={href(['d', deck.id, 'test'])}>
            Take a test
          </a>
          <a className="btn ghost" href={href(['d', deck.id, 'notes', deck.topicList[0]?.id ?? ''])}>
            Read notes
          </a>
          {deck.glossary.length > 0 && (
            <a className="btn ghost" href={href(['d', deck.id, 'glossary'])}>
              Glossary · {deck.glossary.length} terms
            </a>
          )}
        </div>
        {counts.changed > 0 && (
          <div className="hint">
            {counts.changed} card{counts.changed === 1 ? '' : 's'} changed since you last reviewed{' '}
            {counts.changed === 1 ? 'it' : 'them'}. Each one is marked "Updated" when it comes up.
          </div>
        )}
      </div>

      <table className="topics">
        <thead>
          <tr>
            <th>Topic</th>
            <th>Cards</th>
            <th>Progress</th>
            <th>Due</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {deck.topicList.map((t, i) => (
            <TopicRow key={t.id} deck={deck} topicId={t.id} index={i} />
          ))}
        </tbody>
      </table>
      <Shortcuts />
    </div>
  );
}

function TopicRow({ deck, topicId, index }: { deck: Deck; topicId: string; index: number }) {
  const topic = deck.topicList.find((t) => t.id === topicId)!;
  const cards = deck.cards.filter((c) => c.topicId === topicId);
  const counts = useCounts(cards);
  return (
    <tr>
      <td>
        <a href={href(['d', deck.id, 'notes', topic.id])} className="topic-title">
          <span className="muted">{index + 1}.</span> {topic.title}
        </a>
        <span className={`chip level-${topic.level === 'mixed' ? 'interaction' : topic.level}`}>{topic.level}</span>
      </td>
      <td>{counts.total}</td>
      <td className="pcell">
        <ProgressBar counts={counts} />
      </td>
      <td>{counts.due || ''}</td>
      <td className="row-actions">
        <a href={href(['d', deck.id, 'notes', topic.id])}>Notes</a>
        <a href={href(['d', deck.id, 'study'], { topics: topic.id, mode: 'due' })}>Study</a>
        <a href={href(['d', deck.id, 'study'], { topics: topic.id, mode: 'all' })}>Cram</a>
        <a href={href(['d', deck.id, 'test'], { topics: topic.id })}>Test</a>
      </td>
    </tr>
  );
}

function Stat({ n, label, accent }: { n: number; label: string; accent?: boolean }) {
  return (
    <div className={`stat ${accent ? 'accent' : ''}`}>
      <div className="stat-n">{n}</div>
      <div className="stat-l">{label}</div>
    </div>
  );
}

function Shortcuts() {
  return (
    <details className="shortcuts">
      <summary>Keyboard shortcuts</summary>
      <ul>
        <li>
          <kbd>space</kbd> show answer · <kbd>y</kbd>/<kbd>n</kbd> knew it / didn't
        </li>
        <li>
          <kbd>1</kbd>–<kbd>5</kbd> pick a choice · <kbd>t</kbd>/<kbd>f</kbd> true/false · <kbd>enter</kbd> check
        </li>
        <li>
          After answering in Study: <kbd>1</kbd> Again · <kbd>2</kbd> Hard · <kbd>3</kbd> Good · <kbd>4</kbd> Easy ·{' '}
          <kbd>enter</kbd> the suggested rating
        </li>
        <li>
          In Test: <kbd>enter</kbd> next question
        </li>
      </ul>
    </details>
  );
}

function ProgressTools() {
  const file = useRef<HTMLInputElement>(null);
  return (
    <div className="tools">
      <h3>Progress</h3>
      <p className="muted small">Progress lives in this browser's localStorage. Export it to back it up or move it.</p>
      <button
        onClick={() => {
          const blob = new Blob([exportProgress()], { type: 'application/json' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = `flashcards-progress-${new Date().toISOString().slice(0, 10)}.json`;
          a.click();
        }}
      >
        Export
      </button>
      <button onClick={() => file.current?.click()}>Import</button>
      <input
        ref={file}
        type="file"
        accept="application/json"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          try {
            importProgress(await f.text());
          } catch (err) {
            alert(String(err));
          }
        }}
      />
      <button
        className="ghost bad-text"
        onClick={() => {
          if (confirm('Reset ALL progress for every deck?')) resetProgress();
        }}
      >
        Reset all
      </button>
    </div>
  );
}
