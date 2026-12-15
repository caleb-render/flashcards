import { useSyncExternalStore } from 'react';
import type { DeckCard } from './types';

/**
 * Spaced repetition state, stored in localStorage. A trimmed-down SM-2:
 * each card has an ease factor and an interval in days.
 */
export interface CardState {
  ease: number;
  interval: number; // days
  due: number; // epoch ms
  reps: number; // successful reviews in a row
  lapses: number;
  reviews: number;
  last: number; // epoch ms of last review
  hash: string; // content hash when last reviewed
}

export interface TestRecord {
  at: number;
  deckId: string;
  topics: string[];
  total: number;
  correct: number;
  /** DeckCard keys */
  missed: string[];
}

interface Store {
  version: 1;
  cards: Record<string, CardState>;
  tests: TestRecord[];
}

export type Rating = 'again' | 'hard' | 'good' | 'easy';

const KEY = 'flashcards.progress.v1';
const DAY = 86_400_000;
const MINUTE = 60_000;

function load(): Store {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Store;
      if (parsed.version === 1) return { version: 1, cards: parsed.cards ?? {}, tests: parsed.tests ?? [] };
    }
  } catch {
    // fall through to a fresh store
  }
  return { version: 1, cards: {}, tests: [] };
}

let store: Store = load();
const listeners = new Set<() => void>();

function commit(next: Store) {
  store = next;
  localStorage.setItem(KEY, JSON.stringify(store));
  listeners.forEach((l) => l());
}

window.addEventListener('storage', (e) => {
  if (e.key === KEY) {
    store = load();
    listeners.forEach((l) => l());
  }
});

export function useProgress(): Store {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => store,
  );
}

export function getState(id: string): CardState | undefined {
  return store.cards[id];
}

/** What the next state would be for each rating; used to label buttons with intervals. */
export function schedule(prev: CardState | undefined, rating: Rating, hash: string, now = Date.now()): CardState {
  const s: CardState = prev
    ? { ...prev }
    : { ease: 2.5, interval: 0, due: now, reps: 0, lapses: 0, reviews: 0, last: 0, hash };
  s.reviews += 1;
  s.last = now;
  s.hash = hash;
  switch (rating) {
    case 'again':
      s.lapses += s.reps > 0 ? 1 : 0;
      s.reps = 0;
      s.interval = 0;
      s.ease = Math.max(1.3, s.ease - 0.2);
      s.due = now + 1 * MINUTE;
      return s;
    case 'hard':
      s.interval = s.reps === 0 ? 0.5 : Math.max(1, s.interval * 1.2);
      s.ease = Math.max(1.3, s.ease - 0.15);
      break;
    case 'good':
      s.interval = s.reps === 0 ? 1 : s.reps === 1 ? 3 : s.interval * s.ease;
      break;
    case 'easy':
      s.interval = s.reps === 0 ? 4 : s.interval * s.ease * 1.3;
      s.ease += 0.15;
      break;
  }
  s.reps += 1;
  s.due = now + s.interval * DAY;
  return s;
}

/**
 * Applies a rating. Pass `from` to rate from an earlier state instead of the current one,
 * e.g. when the card was already rated this session and the rating is being changed.
 */
export function rate(dc: DeckCard, rating: Rating, from?: { state: CardState | undefined }) {
  const next = schedule(from ? from.state : store.cards[dc.key], rating, dc.hash);
  commit({ ...store, cards: { ...store.cards, [dc.key]: next } });
}

/** A missed test answer makes the card due now so Study picks it up. */
export function recordTest(rec: TestRecord, deckCards: Map<string, DeckCard>) {
  const cards = { ...store.cards };
  const now = Date.now();
  for (const id of rec.missed) {
    const dc = deckCards.get(id);
    if (!dc) continue;
    const prev = cards[id];
    cards[id] = prev
      ? { ...prev, due: now, reps: 0, interval: 0, ease: Math.max(1.3, prev.ease - 0.2), lapses: prev.lapses + 1 }
      : { ease: 2.3, interval: 0, due: now, reps: 0, lapses: 1, reviews: 0, last: 0, hash: dc.hash };
  }
  commit({ ...store, cards, tests: [...store.tests, rec].slice(-200) });
}

export type CardStatus = 'new' | 'learning' | 'review' | 'mature';

export function status(s: CardState | undefined): CardStatus {
  if (!s || s.reviews === 0) return 'new';
  if (s.interval < 1) return 'learning';
  if (s.interval < 21) return 'review';
  return 'mature';
}

export function isDue(s: CardState | undefined, now = Date.now()): boolean {
  return !!s && s.reviews > 0 && s.due <= now;
}

export function isChanged(dc: DeckCard, s: CardState | undefined): boolean {
  return !!s && s.reviews > 0 && s.hash !== dc.hash;
}

/** "1 minute", "12 hours", "4 days": for the rating buttons. */
export function formatIntervalLong(days: number): string {
  const n = (v: number, unit: string) => `${v} ${unit}${v === 1 ? '' : 's'}`;
  if (days <= 0) return n(1, 'minute');
  if (days < 1) return n(Math.round(days * 24), 'hour');
  if (days < 30) return n(Math.round(days), 'day');
  if (days < 365) return n(Math.round(days / 30), 'month');
  return `${(days / 365).toFixed(1)} years`;
}

export function formatInterval(days: number): string {
  if (days <= 0) return '1m';
  if (days < 1) return `${Math.round(days * 24)}h`;
  if (days < 30) return `${Math.round(days)}d`;
  if (days < 365) return `${Math.round(days / 30)}mo`;
  return `${(days / 365).toFixed(1)}y`;
}

export function exportProgress(): string {
  return JSON.stringify(store, null, 2);
}

export function importProgress(json: string) {
  const parsed = JSON.parse(json) as Store;
  if (parsed.version !== 1 || typeof parsed.cards !== 'object') throw new Error('Not a progress export');
  commit({ version: 1, cards: parsed.cards, tests: parsed.tests ?? [] });
}

/** Forget progress for the given cards, or everything when none are given. */
export function resetProgress(deckCards?: DeckCard[]) {
  if (!deckCards) {
    commit({ version: 1, cards: {}, tests: [] });
    return;
  }
  const cards = { ...store.cards };
  for (const dc of deckCards) delete cards[dc.key];
  const deckIds = new Set(deckCards.map((d) => d.deckId));
  commit({ ...store, cards, tests: store.tests.filter((t) => !deckIds.has(t.deckId)) });
}
