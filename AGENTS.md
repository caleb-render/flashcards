# Agent guide

This is a personal, local flashcard app (Vite + React + TS). Study content is
JSON under `content/decks/`; the app code is generic and knows nothing about
any one deck.

- Content work (create a deck, refresh cards, fix a card): read `CONTENT.md`
  first and follow it. Verify every claim against the code in the deck's repos.
  Keep card ids stable. Create new decks in their own ignored directories.
  For existing decks start with `npm run refresh -- --deck <id>` to see what
  changed. Finish with `npm run refresh -- --deck <id> --stamp` for personal decks.
  Leave the portable example unstamped.
- App work: `npm run typecheck` must pass. Keep the app deck-agnostic.
- Diagrams render with pele (Mermaid syntax), not mermaid.js.
