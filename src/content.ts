import type { Deck, DeckCard, DeckManifest, Glossary, Ref, RepoConfig, Topic } from './types';

// Vite inlines every deck/topic file and hot-reloads the page when one changes.
const manifestModules = import.meta.glob<{ default: DeckManifest }>('../content/decks/*/deck.json', { eager: true });
const topicModules = import.meta.glob<{ default: Topic }>('../content/decks/*/topics/*.json', { eager: true });
const glossaryModules = import.meta.glob<{ default: Glossary }>('../content/decks/*/glossary.json', { eager: true });

function hashString(s: string): string {
  // FNV-1a, 32-bit. Only used to notice that a card's content changed.
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

export const contentProblems: string[] = [];

function loadDecks(): Deck[] {
  const topicsByDeck = new Map<string, Map<string, Topic>>();
  for (const [path, mod] of Object.entries(topicModules)) {
    const m = path.match(/decks\/([^/]+)\/topics\/([^/]+)\.json$/);
    if (!m) continue;
    const [, deckId, fileId] = m;
    const topic = mod.default;
    if (topic.id !== fileId) contentProblems.push(`${deckId}/${fileId}.json: id is "${topic.id}", expected "${fileId}"`);
    if (!topicsByDeck.has(deckId)) topicsByDeck.set(deckId, new Map());
    topicsByDeck.get(deckId)!.set(fileId, topic);
  }

  const decks: Deck[] = [];
  for (const [path, mod] of Object.entries(manifestModules)) {
    const id = path.match(/decks\/([^/]+)\/deck\.json$/)![1];
    const manifest = mod.default;
    const available = topicsByDeck.get(id) ?? new Map<string, Topic>();
    const topicList: Topic[] = [];
    for (const tid of manifest.topics) {
      const t = available.get(tid);
      if (t) topicList.push(t);
      else contentProblems.push(`${id}/deck.json lists "${tid}" but topics/${tid}.json is missing`);
    }
    const cards: DeckCard[] = topicList.flatMap((t) =>
      (t.cards ?? []).map((card) => ({
        key: `${id}::${card.id}`,
        card,
        deckId: id,
        topicId: t.id,
        topicTitle: t.title,
        hash: hashString(JSON.stringify(card)),
      })),
    );
    const glossary = glossaryModules[path.replace(/deck\.json$/, 'glossary.json')]?.default.terms ?? [];
    decks.push({ ...manifest, id, topicList, cards, glossary });
  }
  return decks.sort((a, b) => a.title.localeCompare(b.title));
}

export const decks = loadDecks();
export const allCards: DeckCard[] = decks.flatMap((d) => d.cards);
export const cardByKey = new Map(allCards.map((c) => [c.key, c]));

export function deckById(id: string): Deck | undefined {
  return decks.find((d) => d.id === id);
}

export function repoFor(deck: Deck, ref: Ref): RepoConfig | undefined {
  return deck.repos[ref.repo ?? deck.defaultRepo];
}
