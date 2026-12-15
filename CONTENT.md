# Content authoring guide

All study content is plain JSON under `content/decks/`. The app reads it at
startup, and the dev server hot-reloads when a file changes, so editing a file
is enough. Agents creating or refreshing content should read this whole file
first.

```
content/decks/<deck-id>/
  deck.json              # title, repos, topic order
  topics/<topic-id>.json # one file per topic
  glossary.json          # optional: terms shown as hover tooltips
```

A deck covers one subject and can reference multiple local Git checkouts.
Use a fresh kebab-case directory name. Only the bundled `example` is tracked.

## deck.json

```json
{
  "title": "Reading Lists",
  "description": "How readers save books for later.",
  "repos": {
    "library": {
      "path": "~/projects/library",
      "github": "example/library",
      "branch": "main",
      "watch": ["src/library/"]
    }
  },
  "defaultRepo": "library",
  "topics": ["overview", "data-model"]
}
```

- Set `path` to the checkout root. Omit `github` and `branch` for local-only
  references. For GitHub links, specify the actual branch.
- `topics` sets the display order. A topic file that is not listed is ignored
  (validate warns).
- `verifiedAgainst` is the commit the content was last checked against.
  `npm run refs -- --stamp` sets it to each repo's current HEAD.
- `watch` lists path prefixes for the feature. `npm run stale` reports changed
  files under them that no card references yet, which is how new behavior gets
  noticed.

## Topic file

```json
{
  "id": "data-model",                 // must equal the filename without .json
  "title": "Data model & persistence",
  "level": "low",                     // "high" | "low" | "mixed"
  "summary": "Markdown study notes. 3-8 short paragraphs or bullet lists. Shown in Notes.",
  "diagram": "flowchart LR\n  A-->B", // optional Mermaid shown under the summary
  "refs": [Ref],                      // key files for the topic
  "cards": [Card]
}
```

## Ref

```json
{ "path": "src/library/list.ts", "symbol": "ReadingList", "line": 20, "note": "the model" }
```

- `path` is relative to the repo root. Required.
- `repo` picks a key from the deck's `repos`. It defaults to `defaultRepo`.
- `symbol` is a func/type/const/field name in that file. Use `Type.Method` or
  `Type.Field` for methods and fields. Strongly preferred: `npm run refs`
  resolves `line` from `symbol`, so line numbers stay correct as code moves.
- `line` is optional; the refs script overwrites it.
- `note` is optional and short.

## Card

Every card has these fields:

| field         | required | notes |
|---------------|----------|-------|
| `id`          | yes | `"<topic-id>/<kebab-slug>"`, unique within the deck, **stable**. Progress is keyed on it. Keep the id when you edit a card. Pick a new id only when the card asks about something else. |
| `type`        | yes | `qa` \| `mcq` \| `tf` \| `cloze` \| `order` |
| `level`       | yes | `high` (product/concept), `low` (code-level detail), `interaction` (how components talk to each other / flows across packages) |
| `tags`        | no  | free-form strings |
| `refs`        | no  | `Ref[]` that back up the card. Every card should have at least one. |
| `explanation` | no  | Markdown shown after answering. Explain *why*, not just restate. |
| `diagram`     | no  | Mermaid source, shown with the explanation. |

Type-specific fields:

- **qa** — `prompt` (md), `answer` (md). Self-graded. Good for "explain",
  "what happens when", "why".
- **mcq** — `prompt` (md), `choices` (md[], 3-5 items), `correct` (number[] of
  0-based indexes; more than one means "select all that apply"). Distractors
  must be plausible (real names from the codebase used in the wrong place) and
  **about as long and specific as the correct choice**. The app shuffles
  choices unless one says "above" or "below".
- **tf** — `statement` (md), `correct` (boolean).
- **cloze** — `text` (md) with blanks written `{{answer}}` or
  `{{answer|alt1|alt2}}`. Matching ignores case, surrounding whitespace,
  quotes, and backticks. Keep blanks to short identifiers/values, 1-3 per card.
  Blanks may sit inside inline code.
- **order** — `prompt` (md), `items` (string[] in the **correct** order, 3-7
  items). The app shuffles them.

Markdown supports GFM (tables, code fences, inline code). A ```` ```mermaid ````
fence inside markdown also renders as a diagram.

Diagrams are rendered with [pele](https://pele.run), which targets Mermaid
12.1 syntax (flowchart, sequenceDiagram, erDiagram, stateDiagram-v2,
classDiagram, and more). In node labels, quote text that has parentheses,
slashes or dots: `A["src/library/index.ts"]`. `npm run validate` parses every
diagram.

## Glossary

`glossary.json` defines the deck's product and repo-specific names. The app
underlines the first mention of each term in every block of notes and card
text, and hovering one shows its definition. The deck also gets a Glossary
page. Tooltips are off on Test questions, since a definition can give the
answer away. They come back in the feedback after you answer.

```json
{
  "terms": [
    {
      "id": "reading-list",                // stable kebab-case
      "term": "Reading List",              // display name, also matched
      "aliases": ["ReadingList"],       // other spellings to match
      "definition": "1-3 short sentences of markdown.",
      "refs": [Ref]                        // optional: where it is defined
    }
  ]
}
```

How matching works:

- A string with no spaces that has an uppercase letter after its first
  character, or contains `_` or `.`, is an identifier. It matches
  case-sensitively as a whole word, including inside inline code.
  `ReadingList` does not match inside `ReadingListLink`.
- Any other string matches case-insensitively as a whole phrase, with an
  optional plural `s`/`es`. "Reading List" also matches "reading lists".
- When two strings match at the same place, the longer one wins.

Include names a reader would hover over: product terms, key types, packages,
enums and constants. Leave out generic words such as "service", "deploy" and
"build", because they would be underlined everywhere. `npm run validate`
rejects a string that belongs to two terms. It also warns about terms that
appear in no card or note. Glossary refs count for `npm run refs` and
`npm run stale` like card refs do. When a refresh renames something, update
the glossary too.

## Writing good cards

- Ground every claim in code you actually read, and cite it in `refs`. Do not
  state something from a commit message or comment as fact without checking
  the code. If you could not verify it, say so in the explanation or leave it out.
- Mix levels: what the product does for users (`high`), exact names, rules and
  limits (`low`), and how packages call each other in a flow (`interaction`).
- Ask about behavior and interactions, not code structure. Avoid "which
  package owns X", "where does Y live", "does A import B", and questions about
  interfaces or dependency-injection patterns. Ask instead what each piece
  decides, what it hands to the next one, and what happens on success or
  failure. Use package and type names in answers and explanations as context.
  Put the package map in the topic notes, not in cards.
- Test behavior, never evidence. Leave specific instances out of every card,
  explanation and note: commit SHAs, ticket and incident keys (`TASK-1234`,
  `INC-12`), PR and migration numbers, dates, one-off backfill jobs and
  specific dashboards. Don't ask about history either ("why did X change",
  "what did migration N add", "X used to do Y"), or to order changes by when
  they landed. Ask what the code or schema does now: for a bug fix, "X is
  loaded without Y; what does Z return, and what would break otherwise?"; for
  a migration, what the schema allows or what happened to existing rows.
- Don't make anyone recall exact error message text. Ask what the user is told
  or what they must do; put the verbatim message in the explanation if it helps.
  `npm run validate` warns about ids anywhere in a card and history phrasing in
  a question.
- Prefer "why" and "what happens when" over trivia. Include the important
  constants and limits, because those come up in review.
- One idea per card. Answers fit on a screen.
- Ask each fact once in the whole deck. Before adding a card, search the other
  topics for it. The overview topic gives the mental model; it does not repeat
  cards that belong to a detail topic.
- Add a `diagram` where a picture helps: flows, state machines, relationships.
- Write American English.

## Creating a new deck

1. `mkdir -p content/decks/<deck-id>/topics`, then write `deck.json` with the
   repos, `watch` paths and topic order.
2. Write one topic file per area, 15-30 cards each unless a smaller set is requested, starting with an
   `overview` topic for the mental model. Then write `glossary.json` for the
   names the cards use.
3. Run `npm run refresh -- --deck <deck-id>`. Fix warnings and errors, then
   run `npm run refresh -- --deck <deck-id> --stamp` after verification.
   The bundled example uses this repo and ships without a commit baseline
   so it works in independent copies.

## Refreshing a deck after the code changes

`npm run refresh -- --deck <id>` runs steps 1, 3 and 4 in one go, without
stamping. Then edit the cards, and finish with
`npm run refresh -- --deck <id> --stamp`.

1. `npm run stale -- --deck <id>` lists:
   - cards whose refs touch files changed since `verifiedAgainst`
   - refs to moved or deleted files
   - changed files under `watch` paths that no card references yet
   - the commit subjects for context
2. Re-read the code. Edit the affected cards and keep their ids. Add cards for
   new behavior, and delete cards for removed behavior.
3. `npm run refs -- --deck <id> --stamp` re-resolves line numbers, flags
   missing symbols, and records the new verified commit.
4. `npm run validate -- --deck <id>` checks the schema and parses every diagram.

When a card's content changes, the app marks it "Updated" the next time it
comes up in study. Its schedule is kept.
