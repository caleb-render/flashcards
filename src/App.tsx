import { decks, deckById } from './content';
import { href, useRoute } from './router';
import type { Level } from './types';
import { GlossaryProvider } from './glossary';
import { DeckHome, DeckList } from './views/DeckHome';
import { Glossary } from './views/Glossary';
import { Notes } from './views/Notes';
import { Study, type StudyParams } from './views/Study';
import { Test } from './views/Test';

function list(v: string | null): string[] | undefined {
  const xs = (v ?? '').split(',').filter(Boolean);
  return xs.length ? xs : undefined;
}

export function App() {
  const { parts, query } = useRoute();
  const [section, deckId, view, arg] = parts;
  const deck = section === 'd' && deckId ? deckById(deckId) : undefined;

  let body: React.ReactNode;
  if (!deck) {
    body = <DeckList />;
  } else if (view === 'notes') {
    body = <Notes deck={deck} topicId={arg ?? deck.topicList[0]?.id} />;
  } else if (view === 'study') {
    const mode = (query.get('mode') ?? 'due') as StudyParams['mode'];
    const params: StudyParams = {
      mode,
      topics: list(query.get('topics')),
      levels: list(query.get('levels')) as Level[] | undefined,
      keys: list(query.get('keys'))?.map((id) => `${deck.id}::${id}`),
      shuffle: query.get('order') === 'random',
    };
    body = <Study deck={deck} params={params} />;
  } else if (view === 'glossary') {
    body = <Glossary deck={deck} focus={query.get('term') ?? undefined} />;
  } else if (view === 'test') {
    body = <Test deck={deck} presetTopics={list(query.get('topics'))} />;
  } else {
    body = <DeckHome deck={deck} />;
  }

  return (
    <>
      <header className="topbar">
        <a href="#/" className="brand">
          🗂️ Flashcards
        </a>
        {deck && (
          <>
            <span className="crumb">/</span>
            <a href={href(['d', deck.id])}>{deck.title}</a>
          </>
        )}
        <span className="spacer" />
        {deck && (
          <nav className="topnav">
            <a href={href(['d', deck.id, 'notes', deck.topicList[0]?.id ?? ''])} className={view === 'notes' ? 'on' : ''}>
              Notes
            </a>
            <a href={href(['d', deck.id, 'study'], { mode: 'due' })} className={view === 'study' ? 'on' : ''}>
              Study
            </a>
            <a href={href(['d', deck.id, 'test'])} className={view === 'test' ? 'on' : ''}>
              Test
            </a>
            {deck.glossary.length > 0 && (
              <a href={href(['d', deck.id, 'glossary'])} className={view === 'glossary' ? 'on' : ''}>
                Glossary
              </a>
            )}
          </nav>
        )}
        {!deck && decks.length > 0 && <span className="muted small">{decks.length} deck(s)</span>}
      </header>
      <main>{deck ? <GlossaryProvider deck={deck}>{body}</GlossaryProvider> : body}</main>
    </>
  );
}
