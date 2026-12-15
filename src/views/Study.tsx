import { useEffect, useMemo, useRef, useState } from 'react';
import { CardView } from '../components/CardView';
import {
  formatIntervalLong,
  getState,
  isChanged,
  isDue,
  rate,
  schedule,
  status,
  type CardState,
  type Rating,
} from '../progress';
import { href } from '../router';
import type { Deck, DeckCard, Level } from '../types';

const NEW_PER_SESSION = 20;

export interface StudyParams {
  topics?: string[];
  levels?: Level[];
  mode: 'due' | 'all' | 'keys';
  keys?: string[];
  /** Shuffle the queue instead of keeping authored (topic) order. */
  shuffle?: boolean;
}

function shuffled<T>(xs: T[]): T[] {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function buildQueue(deck: Deck, p: StudyParams): DeckCard[] {
  let pool = deck.cards;
  if (p.mode === 'keys' && p.keys) {
    const want = new Set(p.keys);
    return pool.filter((c) => want.has(c.key));
  }
  if (p.topics?.length) pool = pool.filter((c) => p.topics!.includes(c.topicId));
  if (p.levels?.length) pool = pool.filter((c) => p.levels!.includes(c.card.level));
  if (p.mode === 'all') return p.shuffle ? shuffled(pool) : pool;
  const now = Date.now();
  const due = pool
    .filter((c) => isDue(getState(c.key), now))
    .sort((a, b) => getState(a.key)!.due - getState(b.key)!.due);
  // New cards come in authored order: topics build on each other.
  const fresh = pool.filter((c) => status(getState(c.key)) === 'new').slice(0, NEW_PER_SESSION);
  // Interleave so a session is not all reviews then all new.
  const out: DeckCard[] = [];
  let i = 0;
  let j = 0;
  while (i < due.length || j < fresh.length) {
    if (i < due.length) out.push(due[i++]);
    if (i < due.length) out.push(due[i++]);
    if (j < fresh.length) out.push(fresh[j++]);
  }
  return out;
}

const RATINGS: { r: Rating; label: string; key: string; help: string }[] = [
  { r: 'again', label: 'Again', key: '1', help: "Didn't know it. It comes back a few cards later in this session." },
  { r: 'hard', label: 'Hard', key: '2', help: 'Got it, but it was a struggle. Comes back sooner than Good.' },
  { r: 'good', label: 'Good', key: '3', help: 'Knew it.' },
  { r: 'easy', label: 'Easy', key: '4', help: 'Knew it instantly. Waits the longest before coming back.' },
];

const ratingLabel = (r: Rating) => RATINGS.find((x) => x.r === r)!.label;

/** Typing in a field (cloze blanks, recall notes) keeps its own arrow keys. */
function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement;
  return t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable;
}

export function Study({ deck, params }: { deck: Deck; params: StudyParams }) {
  const initial = useMemo(() => buildQueue(deck, params), [deck, JSON.stringify(params)]); // eslint-disable-line
  const [queue, setQueue] = useState(initial);
  const [pos, setPos] = useState(0);
  const [answer, setAnswer] = useState<null | boolean>(null);
  const [tally, setTally] = useState({ seen: 0, correct: 0, again: 0 });
  // Ratings given this session, by queue position, with the state before the rating so
  // going back and rating again replaces the rating instead of stacking a second one.
  const [rated, setRated] = useState<Record<number, { before: CardState | undefined; rating: Rating }>>({});
  const startedWith = useRef(initial.length);

  useEffect(() => {
    setQueue(initial);
    setPos(0);
    setAnswer(null);
    setRated({});
    startedWith.current = initial.length;
  }, [initial]);

  const current = queue[pos];
  const suggested: Rating = answer === false ? 'again' : 'good';

  const prior = rated[pos];

  const doRate = (r: Rating) => {
    if (!current || answer === null) return;
    const before = prior ? prior.before : getState(current.key);
    rate(current, r, { state: before });
    let nextRated = { ...rated, [pos]: { before, rating: r } };
    if (!prior)
      setTally((t) => ({ seen: t.seen + 1, correct: t.correct + (answer ? 1 : 0), again: t.again + (r === 'again' ? 1 : 0) }));
    if (r === 'again' && prior?.rating !== 'again') {
      // See it again a few cards later in this session.
      const at = Math.min(queue.length, pos + 4);
      const next = [...queue];
      next.splice(at, 0, current);
      setQueue(next);
      // Positions at or after the insert moved down one.
      nextRated = Object.fromEntries(Object.entries(nextRated).map(([k, v]) => [Number(k) >= at ? Number(k) + 1 : k, v]));
    }
    setRated(nextRated);
    setAnswer(null);
    setPos((p) => p + 1);
  };

  /** Previous / Next: move without rating. A skipped card stays due for next time. */
  const move = (delta: number) => {
    setAnswer(null);
    setPos((p) => Math.max(0, Math.min(queue.length, p + delta)));
  };

  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        move(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        move(1);
      }
    };
    window.addEventListener('keydown', fn);
    return () => window.removeEventListener('keydown', fn);
  });

  useEffect(() => {
    if (answer === null) return;
    const fn = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === 'TEXTAREA') return;
      const found = RATINGS.find((x) => x.key === e.key);
      if (found) {
        e.preventDefault();
        doRate(found.r);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        doRate(suggested);
      }
    };
    // Defer so the keypress that submitted the answer does not also rate it.
    const id = window.setTimeout(() => window.addEventListener('keydown', fn), 0);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('keydown', fn);
    };
  });

  const back = href(['d', deck.id]);

  if (!initial.length) {
    return (
      <div className="page center">
        <h2>Nothing to study here</h2>
        <p className="muted">No cards are due and there are no new cards for this selection.</p>
        <div className="hero-actions">
          <a className="btn primary" href={href(['d', deck.id, 'study'], { ...toQuery(params), mode: 'all' })}>
            Cram all of them anyway
          </a>
          <a className="btn" href={back}>
            Back
          </a>
        </div>
      </div>
    );
  }

  if (!current) {
    return (
      <div className="page center">
        <h2>Session done</h2>
        <p>
          {tally.seen} reviews · {tally.correct} right on the first try · {tally.again} sent back with Again
        </p>
        <div className="hero-actions">
          <button onClick={() => move(-1)}>
            <kbd>←</kbd> Previous card
          </button>
          <a className="btn primary" href={back}>
            Back to deck
          </a>
          <a className="btn" href={href(['d', deck.id, 'test'], { topics: params.topics?.join(',') })}>
            Test yourself
          </a>
        </div>
      </div>
    );
  }

  const state = prior ? prior.before : getState(current.key);
  return (
    <div className="page study">
      <div className="session-bar">
        <a href={back}>← End session</a>
        <div className="session-progress">
          <div style={{ width: `${(pos / queue.length) * 100}%` }} />
        </div>
        <span className="muted small">
          {pos + 1} / {queue.length}
        </span>
      </div>
      <CardView
        key={current.key + ':' + pos}
        dc={current}
        reveal
        onSubmit={setAnswer}
        badge={
          <>
            {status(state) === 'new' && <span className="chip chip-new">New</span>}
            {isChanged(current, state) && <span className="chip chip-warn">Updated</span>}
          </>
        }
      />
      {answer !== null && (
        <>
          <p className="ratings-hint muted small">
            How well did you know it? Your rating sets when this card comes back.
            {prior && ` You rated it ${ratingLabel(prior.rating)} earlier; a new rating replaces that one.`}
          </p>
          <div className="ratings">
            {RATINGS.map(({ r, label, key, help }) => {
              const next = schedule(state, r, current.hash);
              return (
                <button
                  key={r}
                  title={help}
                  className={`rating rating-${r} ${r === suggested ? 'suggested' : ''}`}
                  onClick={() => doRate(r)}
                >
                  <span>
                    {label} <kbd>{key}</kbd>
                  </span>
                  <span className="muted small">
                    {r === 'again' ? 'back this session' : `back in ${formatIntervalLong(next.interval)}`}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}
      <div className="study-nav">
        <button onClick={() => move(-1)} disabled={pos === 0} title="Previous card (←)">
          <kbd>←</kbd> Previous
        </button>
        <span className="muted small">
          {prior && answer === null ? `Rated ${ratingLabel(prior.rating)} earlier this session` : ''}
        </span>
        <button onClick={() => move(1)} title="Next card without rating it; it stays due (→)">
          Next <kbd>→</kbd>
        </button>
      </div>
    </div>
  );
}

function toQuery(p: StudyParams): Record<string, string | undefined> {
  return { topics: p.topics?.join(','), levels: p.levels?.join(',') };
}
