export type Level = 'high' | 'low' | 'interaction';

export interface Ref {
  /** Key into the deck's `repos`; defaults to the deck's `defaultRepo`. */
  repo?: string;
  path: string;
  symbol?: string;
  line?: number;
  note?: string;
}

interface CardBase {
  id: string;
  level: Level;
  tags?: string[];
  refs?: Ref[];
  explanation?: string;
  diagram?: string;
}

export interface QACard extends CardBase {
  type: 'qa';
  prompt: string;
  answer: string;
}
export interface MCQCard extends CardBase {
  type: 'mcq';
  prompt: string;
  choices: string[];
  correct: number[];
}
export interface TFCard extends CardBase {
  type: 'tf';
  statement: string;
  correct: boolean;
}
export interface ClozeCard extends CardBase {
  type: 'cloze';
  text: string;
}
export interface OrderCard extends CardBase {
  type: 'order';
  prompt: string;
  items: string[];
}

export type Card = QACard | MCQCard | TFCard | ClozeCard | OrderCard;
export type CardType = Card['type'];

export interface Topic {
  id: string;
  title: string;
  level: 'high' | 'low' | 'mixed';
  summary: string;
  diagram?: string;
  refs?: Ref[];
  cards: Card[];
}

export interface RepoConfig {
  /** Local checkout, may start with ~ */
  path: string;
  /** owner/name on GitHub, optional */
  github?: string;
  /** Branch for GitHub links, defaults to the remote HEAD */
  branch?: string;
  /** Commit the content was last checked against */
  verifiedAgainst?: { commit: string; date: string };
  /** Path prefixes `npm run stale` watches for changes no card references yet */
  watch?: string[];
}

/** content/decks/<id>/deck.json */
export interface DeckManifest {
  title: string;
  description?: string;
  repos: Record<string, RepoConfig>;
  defaultRepo: string;
  topics: string[];
}

/** One entry in content/decks/<id>/glossary.json */
export interface GlossaryTerm {
  /** Stable kebab-case id */
  id: string;
  /** Display name, also matched in text */
  term: string;
  /** Other spellings that also get the tooltip */
  aliases?: string[];
  /** Short markdown definition */
  definition: string;
  refs?: Ref[];
}

/** content/decks/<id>/glossary.json */
export interface Glossary {
  terms: GlossaryTerm[];
}

export interface Deck extends DeckManifest {
  id: string;
  topicList: Topic[];
  cards: DeckCard[];
  glossary: GlossaryTerm[];
}

/** A card plus where it lives and a hash of its content. */
export interface DeckCard {
  /** Globally unique progress key: "<deckId>::<cardId>" */
  key: string;
  card: Card;
  deckId: string;
  topicId: string;
  topicTitle: string;
  hash: string;
}

/** Result of answering a card. `null` correct means self-graded and not graded yet. */
export interface Outcome {
  correct: boolean;
}

export const TYPE_LABEL: Record<CardType, string> = {
  qa: 'Recall',
  mcq: 'Multiple choice',
  tf: 'True / false',
  cloze: 'Fill in the blank',
  order: 'Put in order',
};

export const LEVEL_LABEL: Record<Level, string> = {
  high: 'High level',
  low: 'Low level',
  interaction: 'Interactions',
};
