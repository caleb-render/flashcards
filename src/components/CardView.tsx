import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { ClozeCard, DeckCard, MCQCard, OrderCard } from '../types';
import { LEVEL_LABEL, TYPE_LABEL } from '../types';
import { GlossaryScope, useGlossaryMarkdown } from '../glossary';
import { Markdown } from './Markdown';
import { Mermaid } from './Mermaid';
import { RefList } from './RefList';

export interface CardViewProps {
  dc: DeckCard;
  /** Show correctness and the explanation right after answering. */
  reveal: boolean;
  /** Called once per card. `correct` is the auto-grade or the self-grade. */
  onSubmit: (correct: boolean) => void;
  badge?: React.ReactNode;
}

function shuffle<T>(xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
}

/** Global key handler active while `active` is true. */
function useKeys(active: boolean, handler: (e: KeyboardEvent) => void) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!active) return;
    const fn = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      ref.current(e);
    };
    window.addEventListener('keydown', fn);
    return () => window.removeEventListener('keydown', fn);
  }, [active]);
}

export function CardView({ dc, reveal, onSubmit, badge }: CardViewProps) {
  const { card } = dc;
  const [done, setDone] = useState<null | boolean>(null);
  const submit = (correct: boolean) => {
    if (done !== null) return;
    setDone(correct);
    onSubmit(correct);
  };
  const showFeedback = done !== null && reveal;

  return (
    <div className={`card card-${card.type}`}>
      <div className="card-meta">
        <span className="chip">{dc.topicTitle}</span>
        <span className={`chip level-${card.level}`}>{LEVEL_LABEL[card.level]}</span>
        <span className="chip chip-muted">{TYPE_LABEL[card.type]}</span>
        {badge}
      </div>

      {card.type === 'qa' && <QA dc={dc} reveal={reveal} done={done} submit={submit} />}
      {card.type === 'mcq' && <MCQ card={card} done={done} reveal={reveal} submit={submit} />}
      {card.type === 'tf' && (
        <TF statement={card.statement} correct={card.correct} done={done} reveal={reveal} submit={submit} />
      )}
      {card.type === 'cloze' && <Cloze card={card} done={done} reveal={reveal} submit={submit} />}
      {card.type === 'order' && <Order card={card} done={done} reveal={reveal} submit={submit} />}

      {showFeedback && (
        <GlossaryScope enabled>
          <div className="after">
            {card.type !== 'qa' && (
              <div className={`verdict ${done ? 'ok' : 'bad'}`}>{done ? 'Correct' : 'Not quite'}</div>
            )}
            {card.explanation && <Markdown>{card.explanation}</Markdown>}
            {card.diagram && <Mermaid code={card.diagram} />}
            <RefList deckId={dc.deckId} refs={card.refs} />
          </div>
        </GlossaryScope>
      )}
    </div>
  );
}

interface PartProps {
  done: null | boolean;
  reveal: boolean;
  submit: (correct: boolean) => void;
}

function QA({ dc, done, submit }: PartProps & { dc: DeckCard }) {
  const card = dc.card as Extract<DeckCard['card'], { type: 'qa' }>;
  const [shown, setShown] = useState(false);
  const [mine, setMine] = useState('');
  useKeys(done === null, (e) => {
    if (isTyping(e)) return;
    if (!shown && (e.key === ' ' || e.key === 'Enter')) {
      e.preventDefault();
      setShown(true);
    } else if (shown && (e.key === 'y' || e.key === 'Enter')) {
      e.preventDefault();
      submit(true);
    } else if (shown && e.key === 'n') {
      e.preventDefault();
      submit(false);
    }
  });
  return (
    <>
      <div className="prompt">
        <Markdown>{card.prompt}</Markdown>
      </div>
      {!shown ? (
        <>
          <textarea
            className="scratch"
            placeholder="Optional: write your answer before revealing… (⌘↵ shows the answer)"
            rows={3}
            value={mine}
            onChange={(e) => setMine(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                setShown(true);
              }
            }}
          />
          <div className="actions">
            <button className="primary" onClick={() => setShown(true)}>
              Show answer <kbd>space</kbd>
            </button>
          </div>
        </>
      ) : (
        <>
          {mine.trim() && (
            <div className="my-answer">
              <div className="answer-label">Your answer</div>
              <div className="my-answer-text">{mine}</div>
            </div>
          )}
          <div className="answer">
            {mine.trim() && <div className="answer-label">Answer</div>}
            <Markdown>{card.answer}</Markdown>
          </div>
          {done === null && (
            <div className="actions">
              <span className="hint">Did you know it?</span>
              <button className="bad" onClick={() => submit(false)}>
                No <kbd>n</kbd>
              </button>
              <button className="ok" onClick={() => submit(true)}>
                Yes <kbd>y</kbd>
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}

function MCQ({ card, done, reveal, submit }: PartProps & { card: MCQCard }) {
  const multi = card.correct.length > 1;
  const order = useMemo(() => {
    const idx = card.choices.map((_, i) => i);
    // Keep authored order when a choice refers to the others ("all of the above").
    return card.choices.some((c) => /above|below/i.test(c)) ? idx : shuffle(idx);
  }, [card]);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const correctSet = new Set(card.correct);

  const toggle = (i: number) => {
    if (done !== null) return;
    if (!multi) {
      setPicked(new Set([i]));
      return;
    }
    const next = new Set(picked);
    if (next.has(i)) next.delete(i);
    else next.add(i);
    setPicked(next);
  };
  const check = () => {
    if (picked.size === 0) return;
    const ok = picked.size === correctSet.size && [...picked].every((i) => correctSet.has(i));
    submit(ok);
  };
  useKeys(done === null, (e) => {
    if (isTyping(e)) return;
    const n = Number(e.key);
    if (n >= 1 && n <= order.length) {
      e.preventDefault();
      toggle(order[n - 1]);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      check();
    }
  });

  return (
    <>
      <div className="prompt">
        <Markdown>{card.prompt}</Markdown>
        {multi && <div className="hint">Select all that apply ({card.correct.length}).</div>}
      </div>
      <ol className="choices">
        {order.map((i, pos) => {
          const isPicked = picked.has(i);
          let cls = isPicked ? 'picked' : '';
          if (done !== null && reveal) {
            if (correctSet.has(i)) cls += ' right';
            else if (isPicked) cls += ' wrong';
          }
          return (
            <li key={i}>
              <button className={`choice ${cls}`} onClick={() => toggle(i)} disabled={done !== null}>
                <kbd>{pos + 1}</kbd>
                <Markdown inline>{card.choices[i]}</Markdown>
              </button>
            </li>
          );
        })}
      </ol>
      {done === null && (
        <div className="actions">
          <button className="primary" onClick={check} disabled={picked.size === 0}>
            Check <kbd>enter</kbd>
          </button>
        </div>
      )}
    </>
  );
}

function TF({ statement, correct, done, reveal, submit }: PartProps & { statement: string; correct: boolean }) {
  const [picked, setPicked] = useState<boolean | null>(null);
  const choose = (v: boolean) => {
    if (done !== null) return;
    setPicked(v);
    submit(v === correct);
  };
  useKeys(done === null, (e) => {
    if (isTyping(e)) return;
    if (e.key === 't' || e.key === '1') choose(true);
    if (e.key === 'f' || e.key === '2') choose(false);
  });
  const cls = (v: boolean) => {
    if (done === null) return '';
    if (!reveal) return picked === v ? 'picked' : '';
    if (v === correct) return 'right';
    return picked === v ? 'wrong' : '';
  };
  return (
    <>
      <div className="prompt">
        <div className="hint">True or false?</div>
        <Markdown>{statement}</Markdown>
      </div>
      <div className="tf">
        <button className={`choice ${cls(true)}`} onClick={() => choose(true)} disabled={done !== null}>
          True <kbd>t</kbd>
        </button>
        <button className={`choice ${cls(false)}`} onClick={() => choose(false)} disabled={done !== null}>
          False <kbd>f</kbd>
        </button>
      </div>
    </>
  );
}

const BLANK = /\{\{(.+?)\}\}/g;

/**
 * Splits cloze text into markdown segments around each {{blank}}. A blank inside an inline
 * code span closes the span before the input and reopens it after, so backticks stay balanced.
 */
export function parseCloze(text: string): { segments: string[]; answers: string[][]; inCode: boolean[] } {
  const segments: string[] = [];
  const answers: string[][] = [];
  const inCode: boolean[] = [];
  let last = 0;
  let open = false; // inside a `code span` at the current position
  for (const m of text.matchAll(BLANK)) {
    let seg = text.slice(last, m.index);
    if (open) seg = '`' + seg;
    const ticks = (text.slice(last, m.index).match(/`/g) ?? []).length;
    open = ticks % 2 === 1 ? !open : open;
    if (open) seg = seg + '`';
    segments.push(seg);
    answers.push(m[1].split('|').map((s) => s.trim()));
    inCode.push(open);
    last = m.index! + m[0].length;
  }
  segments.push((open ? '`' : '') + text.slice(last));
  return { segments: segments.map((s) => s.replace(/``/g, '')), answers, inCode };
}

/** Cloze text with each blank filled by its first answer, for read-only previews. */
export function fillCloze(text: string): string {
  let open = false;
  let last = 0;
  let out = '';
  for (const m of text.matchAll(BLANK)) {
    const before = text.slice(last, m.index);
    if ((before.match(/`/g) ?? []).length % 2 === 1) open = !open;
    const a = m[1].split('|')[0].trim();
    out += before + (open ? a : `**⟨${a}⟩**`);
    last = m.index! + m[0].length;
  }
  return out + text.slice(last);
}

export function normalize(s: string) {
  return s
    .toLowerCase()
    .replace(/[`"']/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[.;,]+$/, '')
    .trim();
}

/** Renders a markdown fragment without wrapping block elements, so it can sit inline next to inputs. */
function InlineMd({ text }: { text: string }) {
  const gloss = useGlossaryMarkdown();
  if (!text) return null;
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={gloss.rehypePlugins}
      components={{ ...gloss.components, p: ({ children }) => <>{children}</> }}
    >
      {text}
    </ReactMarkdown>
  );
}

function Cloze({ card, done, reveal, submit }: PartProps & { card: ClozeCard }) {
  const { segments, answers } = useMemo(() => parseCloze(card.text), [card.text]);
  const [vals, setVals] = useState<string[]>(() => answers.map(() => ''));
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => first.current?.focus(), []);

  const results = vals.map((v, i) => answers[i].some((a) => normalize(a) === normalize(v)));
  const check = () => submit(results.every(Boolean));

  return (
    <>
      <div className="prompt cloze-text">
        {segments.map((seg, i) => (
          <Fragment key={i}>
            <InlineMd text={seg} />
            {i < answers.length && (
              <span className="blank-wrap">
                <input
                  ref={i === 0 ? first : undefined}
                  className={`blank ${done !== null && reveal ? (results[i] ? 'right' : 'wrong') : ''}`}
                  value={vals[i]}
                  disabled={done !== null}
                  size={12}
                  onChange={(e) => setVals(vals.map((v, j) => (j === i ? e.target.value : v)))}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return;
                    e.preventDefault();
                    const next = (e.currentTarget.parentElement?.parentElement?.querySelectorAll('input.blank') ?? [])[i + 1] as
                      | HTMLInputElement
                      | undefined;
                    if (next && !next.value) next.focus();
                    else check();
                  }}
                />
                {done !== null && reveal && !results[i] && <span className="blank-answer">{answers[i][0]}</span>}
              </span>
            )}
          </Fragment>
        ))}
      </div>
      {done === null && (
        <div className="actions">
          <button className="ghost" onClick={() => submit(false)}>
            Give up
          </button>
          <button className="primary" onClick={check}>
            Check <kbd>enter</kbd>
          </button>
        </div>
      )}
    </>
  );
}

function Order({ card, done, reveal, submit }: PartProps & { card: OrderCard }) {
  const initial = useMemo(() => {
    const idx = card.items.map((_, i) => i);
    let s = shuffle(idx);
    for (let tries = 0; tries < 5 && s.every((v, i) => v === i); tries++) s = shuffle(idx);
    return s;
  }, [card]);
  const [seq, setSeq] = useState(initial);
  const [drag, setDrag] = useState<number | null>(null);

  const move = (from: number, to: number) => {
    if (done !== null || to < 0 || to >= seq.length || from === to) return;
    const next = [...seq];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x);
    setSeq(next);
  };
  const check = () => submit(seq.every((v, i) => v === i));
  useKeys(done === null, (e) => {
    if (isTyping(e)) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      check();
    }
  });

  return (
    <>
      <div className="prompt">
        <Markdown>{card.prompt}</Markdown>
        <div className="hint">Drag, or use the arrows, to put these in order (first at top).</div>
      </div>
      <ol className="order">
        {seq.map((itemIdx, pos) => {
          const state = done !== null && reveal ? (itemIdx === pos ? 'right' : 'wrong') : '';
          return (
            <li
              key={itemIdx}
              className={`order-item ${state} ${drag === pos ? 'dragging' : ''}`}
              draggable={done === null}
              onDragStart={() => setDrag(pos)}
              onDragOver={(e) => {
                e.preventDefault();
                if (drag !== null && drag !== pos) {
                  move(drag, pos);
                  setDrag(pos);
                }
              }}
              onDragEnd={() => setDrag(null)}
            >
              <span className="order-pos">{pos + 1}</span>
              <span className="order-text">
                <Markdown inline>{card.items[itemIdx]}</Markdown>
              </span>
              {done === null ? (
                <span className="order-btns">
                  <button onClick={() => move(pos, pos - 1)} disabled={pos === 0} aria-label="Move up">
                    ↑
                  </button>
                  <button onClick={() => move(pos, pos + 1)} disabled={pos === seq.length - 1} aria-label="Move down">
                    ↓
                  </button>
                </span>
              ) : (
                state === 'wrong' && <span className="order-should">should be #{itemIdx + 1}</span>
              )}
            </li>
          );
        })}
      </ol>
      {done !== null && reveal && !seq.every((v, i) => v === i) && (
        <div className="order-correct">
          <div className="hint">Correct order</div>
          <ol>
            {card.items.map((it, i) => (
              <li key={i}>
                <Markdown inline>{it}</Markdown>
              </li>
            ))}
          </ol>
        </div>
      )}
      {done === null && (
        <div className="actions">
          <button className="primary" onClick={check}>
            Check <kbd>enter</kbd>
          </button>
        </div>
      )}
    </>
  );
}

/** Static rendering of a card with its answer, for browsing in Notes. */
export function CardAnswerPreview({ dc }: { dc: DeckCard }) {
  const c = dc.card;
  return (
    <div className="preview">
      <div className="card-meta">
        <span className={`chip level-${c.level}`}>{LEVEL_LABEL[c.level]}</span>
        <span className="chip chip-muted">{TYPE_LABEL[c.type]}</span>
      </div>
      {c.type === 'qa' && (
        <>
          <Markdown>{c.prompt}</Markdown>
          <div className="answer">
            <Markdown>{c.answer}</Markdown>
          </div>
        </>
      )}
      {c.type === 'mcq' && (
        <>
          <Markdown>{c.prompt}</Markdown>
          <ul className="preview-choices">
            {c.choices.map((ch, i) => (
              <li key={i} className={c.correct.includes(i) ? 'right' : 'muted'}>
                {c.correct.includes(i) ? '✓ ' : '· '}
                <Markdown inline>{ch}</Markdown>
              </li>
            ))}
          </ul>
        </>
      )}
      {c.type === 'tf' && (
        <>
          <Markdown>{c.statement}</Markdown>
          <div className="answer">
            <strong>{c.correct ? 'True' : 'False'}</strong>
          </div>
        </>
      )}
      {c.type === 'cloze' && (
        <Markdown>{fillCloze(c.text)}</Markdown>
      )}
      {c.type === 'order' && (
        <>
          <Markdown>{c.prompt}</Markdown>
          <ol>
            {c.items.map((it, i) => (
              <li key={i}>
                <Markdown inline>{it}</Markdown>
              </li>
            ))}
          </ol>
        </>
      )}
      {c.explanation && (
        <div className="preview-expl">
          <Markdown>{c.explanation}</Markdown>
        </div>
      )}
      {c.diagram && <Mermaid code={c.diagram} />}
      <RefList deckId={dc.deckId} refs={c.refs} />
    </div>
  );
}
