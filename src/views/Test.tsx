import { useEffect, useMemo, useState } from 'react';
import { CardAnswerPreview, CardView } from '../components/CardView';
import { GlossaryScope } from '../glossary';
import { cardByKey } from '../content';
import { recordTest, useProgress } from '../progress';
import { go, href } from '../router';
import type { CardType, Deck, DeckCard, Level } from '../types';
import { LEVEL_LABEL, TYPE_LABEL } from '../types';

interface Config {
  topics: string[];
  levels: Level[];
  types: CardType[];
  count: number; // 0 = all
  instant: boolean;
}

const ALL_LEVELS: Level[] = ['high', 'interaction', 'low'];
const ALL_TYPES: CardType[] = ['mcq', 'tf', 'cloze', 'order', 'qa'];

function shuffle<T>(xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function pool(deck: Deck, c: Config): DeckCard[] {
  return deck.cards.filter(
    (dc) => c.topics.includes(dc.topicId) && c.levels.includes(dc.card.level) && c.types.includes(dc.card.type),
  );
}

export function Test({ deck, presetTopics }: { deck: Deck; presetTopics?: string[] }) {
  const [config, setConfig] = useState<Config>(() => ({
    topics: presetTopics?.length ? presetTopics : deck.topicList.map((t) => t.id),
    levels: ALL_LEVELS,
    types: ALL_TYPES,
    count: 20,
    instant: false,
  }));
  const [run, setRun] = useState<DeckCard[] | null>(null);

  useEffect(() => {
    setRun(null);
    if (presetTopics?.length) setConfig((c) => ({ ...c, topics: presetTopics }));
  }, [presetTopics?.join(',')]); // eslint-disable-line

  if (run) return <TestRun deck={deck} cards={run} config={config} onExit={() => setRun(null)} />;

  const available = pool(deck, config);
  const toggle = <T,>(xs: T[], x: T) => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);
  const start = () => {
    const picked = shuffle(available);
    setRun(config.count ? picked.slice(0, config.count) : picked);
  };

  return (
    <div className="page test-setup">
      <a href={href(['d', deck.id])}>← {deck.title}</a>
      <h1>Test</h1>
      <p className="muted">
        A shuffled set of questions. Score is recorded, and anything you miss becomes due in Study right away.
      </p>

      <fieldset>
        <legend>
          Topics{' '}
          <button className="link" onClick={() => setConfig({ ...config, topics: deck.topicList.map((t) => t.id) })}>
            all
          </button>{' '}
          <button className="link" onClick={() => setConfig({ ...config, topics: [] })}>
            none
          </button>
        </legend>
        {deck.topicList.map((t) => (
          <label key={t.id} className="check">
            <input
              type="checkbox"
              checked={config.topics.includes(t.id)}
              onChange={() => setConfig({ ...config, topics: toggle(config.topics, t.id) })}
            />
            {t.title} <span className="muted small">({deck.cards.filter((c) => c.topicId === t.id).length})</span>
          </label>
        ))}
      </fieldset>

      <fieldset>
        <legend>Levels</legend>
        {ALL_LEVELS.map((l) => (
          <label key={l} className="check inline">
            <input
              type="checkbox"
              checked={config.levels.includes(l)}
              onChange={() => setConfig({ ...config, levels: toggle(config.levels, l) })}
            />
            {LEVEL_LABEL[l]}
          </label>
        ))}
      </fieldset>

      <fieldset>
        <legend>Question types</legend>
        {ALL_TYPES.map((t) => (
          <label key={t} className="check inline">
            <input
              type="checkbox"
              checked={config.types.includes(t)}
              onChange={() => setConfig({ ...config, types: toggle(config.types, t) })}
            />
            {TYPE_LABEL[t]}
            {t === 'qa' && <span className="muted small"> (self-graded)</span>}
          </label>
        ))}
      </fieldset>

      <fieldset>
        <legend>Length</legend>
        {[10, 20, 40, 0].map((n) => (
          <label key={n} className="check inline">
            <input type="radio" checked={config.count === n} onChange={() => setConfig({ ...config, count: n })} />
            {n || 'All'}
          </label>
        ))}
        <label className="check inline">
          <input
            type="checkbox"
            checked={config.instant}
            onChange={() => setConfig({ ...config, instant: !config.instant })}
          />
          Show the answer after each question
        </label>
      </fieldset>

      <button className="primary big" disabled={!available.length} onClick={start}>
        Start {config.count ? Math.min(config.count, available.length) : available.length} questions
      </button>
      <TestHistory deck={deck} />
    </div>
  );
}

function TestRun({ deck, cards, config, onExit }: { deck: Deck; cards: DeckCard[]; config: Config; onExit: () => void }) {
  const [pos, setPos] = useState(0);
  const [results, setResults] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [saved, setSaved] = useState(false);
  const finished = pos >= cards.length;

  useEffect(() => {
    if (!finished || saved) return;
    const missed = cards.filter((c) => !results[c.key]).map((c) => c.key);
    recordTest(
      {
        at: Date.now(),
        deckId: deck.id,
        topics: config.topics,
        total: cards.length,
        correct: cards.length - missed.length,
        missed,
      },
      cardByKey,
    );
    setSaved(true);
  }, [finished]); // eslint-disable-line

  const next = () => {
    setSubmitted(false);
    setPos((p) => p + 1);
  };

  useEffect(() => {
    if (!submitted) return;
    const fn = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        next();
      }
    };
    const id = window.setTimeout(() => window.addEventListener('keydown', fn), 0);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('keydown', fn);
    };
  }, [submitted]); // eslint-disable-line

  if (finished) return <TestResults deck={deck} cards={cards} results={results} onAgain={onExit} />;

  const current = cards[pos];
  const answeredCount = Object.keys(results).length;
  return (
    <div className="page study">
      <div className="session-bar">
        <button className="link" onClick={onExit}>
          ← Quit test
        </button>
        <div className="session-progress">
          <div style={{ width: `${(pos / cards.length) * 100}%` }} />
        </div>
        <span className="muted small">
          {pos + 1} / {cards.length}
          {config.instant && answeredCount > 0 && (
            <> · {Object.values(results).filter(Boolean).length} right</>
          )}
        </span>
      </div>
      {/* No glossary tooltips on graded questions: a definition can give the answer away. */}
      <GlossaryScope enabled={false}>
        <CardView
          key={current.key + ':' + pos}
          dc={current}
          reveal={config.instant}
          onSubmit={(ok) => {
            setResults((r) => ({ ...r, [current.key]: ok }));
            setSubmitted(true);
            if (!config.instant) window.setTimeout(next, 150);
          }}
        />
      </GlossaryScope>
      {submitted && config.instant && (
        <div className="actions">
          <button className="primary" onClick={next}>
            {pos + 1 === cards.length ? 'See results' : 'Next'} <kbd>enter</kbd>
          </button>
        </div>
      )}
    </div>
  );
}

function TestResults({
  deck,
  cards,
  results,
  onAgain,
}: {
  deck: Deck;
  cards: DeckCard[];
  results: Record<string, boolean>;
  onAgain: () => void;
}) {
  const correct = cards.filter((c) => results[c.key]).length;
  const pct = Math.round((correct / cards.length) * 100);
  const missed = cards.filter((c) => !results[c.key]);
  const breakdown = useMemo(() => {
    const by = (keyOf: (c: DeckCard) => string, label: (k: string) => string) => {
      const m = new Map<string, { ok: number; n: number }>();
      for (const c of cards) {
        const k = keyOf(c);
        const v = m.get(k) ?? { ok: 0, n: 0 };
        v.n++;
        if (results[c.key]) v.ok++;
        m.set(k, v);
      }
      return [...m.entries()].map(([k, v]) => ({ label: label(k), ...v }));
    };
    return {
      topics: by(
        (c) => c.topicId,
        (k) => deck.topicList.find((t) => t.id === k)?.title ?? k,
      ),
      levels: by(
        (c) => c.card.level,
        (k) => LEVEL_LABEL[k as Level],
      ),
    };
  }, [cards, results, deck]);

  return (
    <div className="page results">
      <h1>
        {pct}% <span className="muted">({correct} / {cards.length})</span>
      </h1>
      <div className="breakdowns">
        {(['topics', 'levels'] as const).map((k) => (
          <table key={k} className="breakdown">
            <thead>
              <tr>
                <th>{k === 'topics' ? 'Topic' : 'Level'}</th>
                <th>Score</th>
              </tr>
            </thead>
            <tbody>
              {breakdown[k].map((row) => (
                <tr key={row.label}>
                  <td>{row.label}</td>
                  <td>
                    <span className="mini-bar">
                      <span style={{ width: `${(row.ok / row.n) * 100}%` }} />
                    </span>{' '}
                    {row.ok}/{row.n}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      </div>
      <div className="hero-actions">
        {missed.length > 0 && (
          <button
            className="primary"
            onClick={() => go(['d', deck.id, 'study'], { mode: 'keys', keys: missed.map((m) => m.card.id).join(',') })}
          >
            Study the {missed.length} I missed
          </button>
        )}
        <button onClick={onAgain}>New test</button>
        <a className="btn ghost" href={href(['d', deck.id])}>
          Back to deck
        </a>
      </div>
      {missed.length > 0 && (
        <>
          <h2>Review what you missed</h2>
          <div className="card-list">
            {missed.map((dc) => (
              <div key={dc.key} className="card-item open">
                <div className="muted small">{dc.topicTitle}</div>
                <CardAnswerPreview dc={dc} />
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function TestHistory({ deck }: { deck: Deck }) {
  const progress = useProgress();
  const tests = progress.tests.filter((t) => t.deckId === deck.id).slice(-10).reverse();
  if (!tests.length) return null;
  return (
    <div className="history">
      <h3>Recent tests</h3>
      <table className="breakdown">
        <tbody>
          {tests.map((t) => (
            <tr key={t.at}>
              <td className="muted small">{new Date(t.at).toLocaleString()}</td>
              <td>
                {Math.round((t.correct / t.total) * 100)}% ({t.correct}/{t.total})
              </td>
              <td className="muted small">
                {t.topics.length === deck.topicList.length ? 'all topics' : `${t.topics.length} topic(s)`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
