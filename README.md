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

## Prompt

Open the **Flashcards** project in your coding agent and give it read access
to the repo you want to study. Copy the prompt below, replacing **how password
reset links expire** with your topic and **~/projects/my-app** with the path
to your local checkout.

> Create a new deck of 10 flashcards about how password reset links expire
> in ~/projects/my-app.
>
> Walk me through the normal flow, how the components interact, and what
> happens when something goes wrong. Mix question types and cite the code
> that supports each answer.
>
> Follow AGENTS.md and CONTENT.md. Choose a unique deck ID, verify the
> answers, validate the deck, and stamp it. Leave the source repo unchanged
> and keep the deck local.

When the agent finishes, open **Decks** and select the new title. Start with
**Notes** for an overview or **Study** to try the questions.

<details>
<summary>Prompt to update an existing deck after the code changes</summary>

Pull the latest code in the source repo, then replace `password-reset` with
your deck’s folder name under `content/decks/`.

> Refresh the password-reset deck using AGENTS.md and CONTENT.md.
> Check what changed since the last verification. Update the questions,
> notes, glossary, and code links. Keep existing card IDs so I keep my
> progress. Verify the answers, validate the deck, and stamp it.

</details>

## Local decks

For manual authoring, see the [example files](content/decks/example/) and
[content guide](CONTENT.md). Vite picks up JSON edits automatically.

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

### Code links

Click a file path to open GitHub in a new tab at the referenced line. Set
`github` to `owner/repo` in the deck’s repo configuration and optionally set
`branch` (defaults to `HEAD`). For this checkout (`path: "."`), Vite can infer
the GitHub repository from the Git remote named `origin`. Without a GitHub
repository, paths appear as selectable text.

## Sanity checks

```sh
npm run typecheck
npm run validate
npm run build
```
