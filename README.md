# Flashcards

Study a codebase with notes, quizzes and spaced repetition. Try **How Flashcards
works** for a five-card tour of the review scheduler. Then ask a coding agent
to turn a feature in a local checkout into your own deck.

## Run locally

Use Node.js 22.13+ or a newer supported LTS and npm. From the project root run

```sh
npm ci
npm start
```

Vite opens the app at http://localhost:5199 by default. Use `npm run dev` to
start without opening a browser. Studying the example needs no other checkout.

## Generate a question set

Open this project in a coding agent that can also read the Git checkout you
want to study. Replace the three placeholders below. Pick a unique deck ID
like `reading-lists`. The agent writes JSON directly, so no model key or
generation service is needed in the app.

```text
Read AGENTS.md and CONTENT.md. Create content/decks/<deck-id>/ to teach
<feature or workflow> from the local Git checkout at <absolute-path>.
Treat that checkout as read-only. Trace the main flow and one failure case
in the code. Start with overview notes and 10 questions covering concepts,
component interactions and implementation details. Mix question types.
Cite a real file and symbol for each answer. Skip unverifiable claims and
secrets. Include watch paths and define unfamiliar terms in the glossary.
Run npm run refresh -- --deck <deck-id>, fix warnings and errors, and
after checking the answers run npm run refresh -- --deck <deck-id> --stamp.
Report any gaps. Leave the example unchanged and do not commit the deck.
```

Open **Decks** and select the new title. Vite picks up JSON edits automatically.
For manual authoring, see the [example files](content/decks/example/) and
[content guide](CONTENT.md).

**Keep personal content local.** Git ignores other deck directories by default.
Vite includes every local deck, including repo paths, in the running app and
in `dist/`. Keep the server local and share source from a clean checkout.
Avoid sharing progress exports, which contain deck and card IDs.

## Using it

- **Notes**: per-topic study notes with a diagram and code links, plus every
  card with its answer. Read these first.
- **Study**: spaced repetition. Each session holds the due cards plus up to 20
  new ones, in topic order. Answer the card, then rate how well you knew it:
  Again, Hard, Good or Easy (keys <kbd>1</kbd>-<kbd>4</kbd>; <kbd>Enter</kbd>
  takes the suggested rating). Each button shows when the card comes back, for
  example "back in 1 day". Again brings it back a few cards later in the same
  session. **Previous** and **Next** (<kbd>←</kbd> <kbd>→</kbd>) flip through
  the session without rating. A skipped card stays due. Rating a card again
  after going back replaces the earlier rating. **Cram** goes through every card
  in a topic, whether or not it is due.
- **Test**: a shuffled quiz across the topics, levels and question types you
  pick. The score is saved, and missed cards become due in Study right away.
- **Glossary**: terms defined by the deck are underlined in notes and cards. Hover one for its
  definition. The Glossary page lists every term, with code links and the
  cards that use it. Test questions hide the underlines so they can't give an
  answer away.

Card types are recall (self-graded), multiple choice, true/false, fill in the
blank, and put-in-order. Levels are **High level** (product and concepts),
**Interactions** (flows across packages), and **Low level** (code details).

Progress lives in the browser's localStorage. Back it up with Export on the
home page (`#/`).

### Optional Neovim integration

Click a `path:line` link on a card to open that file in Neovim. The dev server
sends `:drop +LINE file` to a Neovim listening on
`/tmp/flashcards-nvim.sock`. If none is running, on macOS the first click opens a
Ghostty window (or Terminal.app) with one in the deck's repo, and later clicks
reuse it and bring its window to the front. Close it whenever you like; the
next click opens a new one.

If nothing listens on that socket, a click uses your only running Neovim, if
exactly one is running. Set `FLASHCARDS_NVIM=/path/to.sock` to always use a
specific Neovim. Set `FLASHCARDS_NO_NVIM=1` to never open a window; when there is
no Neovim to use, the link then copies `nvim +LINE /path/to/file` to the
clipboard. The small **GH** link opens the
file on GitHub.

## Refresh a deck

After pulling changes in the source checkout, give your agent this prompt
with the same deck ID as before.

```text
Read CONTENT.md and run npm run refresh -- --deck <deck-id>.
Re-read the changed code, update notes, cards and glossary entries, and
cover new behavior under the watch paths. Keep IDs stable for existing
questions so progress survives. Resolve any missing files or symbols.
After verifying the answers, run npm run refresh -- --deck <deck-id> --stamp.
```

Refresh reports changes since the last verified commit, updates reference
lines and validates the deck. Stamping advances the baseline. For a read-only
change report use `npm run stale -- --deck <deck-id>`.

## Sanity checks

```sh
npm run typecheck
npm run validate
npm run build
```
