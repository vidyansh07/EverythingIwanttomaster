# Writing content

The learner is a **builder who ships with AI tools but is rusty on theory**. They interview within two weeks, mainly for
Forward Deployed Engineer and AI engineer roles. They need to *explain internals out loud* and *solve hard, realistic
problems*, not recognise definitions. Code is Python and TypeScript.

**Read `content/lessons/caching/cache-stampede.yaml` first.** It is the standard for depth, tone and difficulty.
`scripts/schema.mjs` is the exact contract; unknown keys are rejected.

Check your work with `node scripts/validate.mjs <path fragment>` until it prints OK with no warnings you can fix.
The validator runs every code answer, every `calc`, and every model design.

## Rules that matter most

1. **Correct beats clever.** One wrong answer key destroys trust in the rest. Solve every game yourself, from the learner's
   side, before you move on. Every wrong option must be *really* wrong in the situation given, and every right one defensible
   to a senior engineer. If two answers are arguable, add the constraint that decides it.
2. **Hard means a real decision.** Level 1-2: recall. Level 3: apply. Level 4: combine two ideas, or diagnose from symptoms.
   Level 5: competing constraints, a subtle failure, or a tempting wrong answer that a mid-level engineer would choose.
   At least half of a lesson's games must be level 4 or 5. Never "What does X stand for?".
3. **Real and checkable.** Use real systems, papers and incidents. Give a number only when you are confident of it, and say
   whose it is ("in Facebook's 2013 paper"). For anything that changes (versions, prices, market rank, model names, launches,
   protocol upgrades), search the web, and state the date. If you cannot confirm a fact, leave it out. Mark illustrative
   scenarios as made up through wording ("A retailer's sale page..."), never as a real company.
4. **Plain words.** English may be the reader's second language. Short sentences, active voice, common words. Define each term
   the first time. No filler, slogans, hype, emoji or em dashes in place of full stops.
5. **Teach from the concrete to the abstract.** The hook is a situation with stakes. Then the mechanism, then the rule, then
   where the rule breaks.

## Lesson fields

- `hook`: 2-5 sentences, a scene. `predict`: a question to attempt *before* reading. It must be answerable by reasoning.
- `layers`: the same idea for a child, a client who pays, and an engineer. Each must stand alone and be accurate.
- `diagram`: include one in almost every lesson. A grid with x 0-4 and y 0-5, one node per cell. Edges run straight between
  cells, so place nodes so that lines do not cross other nodes. Labels of 22 characters at most. `steps` walk the learner
  through it one move at a time.
- `sections`: 3-6 sections, 600-1100 words in total. Use tables, short code and lists where they help. Put a `reveal`
  question in at least one.
- `real`: one true case with specifics. `numbers`: figures worth memorising. `say`: a 45-60 second spoken interview answer in
  the first person. `traps`: mistakes that candidates make.
- `cards`: 5-8 flashcards that each test one thing. `links`: 1-3 primary sources (papers, RFCs, official docs) with URLs that
  you are sure exist. An empty list is better than a guessed URL.
- `games`: **5-6 per lesson**, using at least 4 different types. Vary the types across your lessons.

## Game types

| type | use it for | watch out for |
|---|---|---|
| `choice` | judgement calls; may include `code` | Options are shuffled, so never refer to their position. Keep them similar in length. If several are right, say "Select all that apply". Every option's `why` teaches something |
| `fill` | code, config, commands, key sentences | Blanks are `___1___`. `blanks` lists accepted answers for each. Give a `bank` of wrong words unless there is only one possible answer. Set `lang` for code |
| `match` | mechanism to consequence, symptom to cause | Each right side must fit only one left side |
| `order` | protocols, incident steps, request paths | The order must be forced, not a matter of taste |
| `sort` | classify symptoms, trade-offs, workloads | Each item belongs in exactly one bucket |
| `bug` | one faulty line in realistic code | `bug` equals that whole line. No comments that give it away. Exactly one real bug |
| `output` | predict what code prints | One to three short lines of output, deterministic, standard library only |
| `estimate` | back-of-envelope sizing | `calc` is a JavaScript expression that equals `answer`. State all assumptions in the prompt. `within: 2` accepts half to double |
| `trace` | walk through an algorithm or protocol state by state | Typed answers are short and unambiguous; otherwise give `options` |
| `sim` | incidents, client calls, negotiations | 5-9 nodes. Wrong moves have believable consequences and sometimes a way back. No choice is silly. Meters change with `fx` |
| `design` | build a system from parts within a budget | At least one tempting part that is wrong or unnecessary. The budget must force a choice |
| `code` | implement an algorithm (JavaScript in the app, Python shown afterwards) | `starter` defines the function but fails the tests. JSON-safe inputs and outputs. Include edge cases and one larger case. `say` is how to explain it in an interview |
| `explain` | speak the answer aloud, then score it against the rubric | Rubric points must be observable |

YAML tips: use `|` blocks for prose and code. Quote strings that contain `: `, `#`, or start with `[`, `{`, `*`, `&`, `!`, `%`, `@` or a
backtick. In flow style `{ t: ..., b: 0 }`, quote any text that contains a comma or a colon.
Markdown (bold, lists, tables, inline code, fenced code) works in every prose field. LaTeX does not; write formulas as inline code.
