# Thirty day flight plan

An offline study app that prepares you for forward deployed engineer and AI engineer interviews in 30 days, at 8 to 9 hours a
day. It has lessons, hard games, working simulators, timed mock interviews and a studio for your own stories.

## Run it

```bash
npm install
```

```bash
npm run dev
```

`npm run build` writes one self-contained file, `dist/index.html`. Open it by double-clicking, or put the `dist` folder on any
static host. On an https host you can install it on your phone, and it works offline.

Progress is saved in your browser only. Use **Logbook → Back up your progress** every few days, and to move to another device.

## How it teaches

| Idea | In the app |
|---|---|
| Try before you read | Every lesson opens with a question |
| Confidence before the answer | You submit as "Guessing", "Fairly sure" or "Certain". Confident misses return the same day |
| Spaced review | Games and cards come back after about 2, 5 and 12 days |
| Mixed practice | "Mixed ten" never repeats a topic back to back |
| Explaining | Every lesson has a child, client and engineer version, and a spoken interview answer |

Days 1 to 14 cover what interviews ask most. Days 15 to 30 add depth and the wide map: trading, blockchain, space, compilers.

## Add or change content

Lessons are YAML files in `content/`. The rules are in [docs/AUTHORING.md](docs/AUTHORING.md), and `scripts/schema.mjs` is the exact
format. To add a lesson, add a line to `content/syllabus.yaml` and create `content/lessons/<track>/<id>.yaml`.

```bash
npm test
```

This checks every file, runs every code solution in JavaScript and Python, recomputes every estimate, and tests the scheduler.
After a build, `npm run test:browser` plays every game in a real browser with its correct answer (needs Playwright).

## Where things are

| Folder | What it holds |
|---|---|
| `content/` | Lessons, mock interviews, scenes, coding problems, interview questions |
| `src/games/` | The 13 game types and their scoring |
| `src/labs/` | One file for each simulator; new `lab-*.tsx` files are found automatically |
| `src/schedule.ts` | Spaced repetition and the 30-day plan |
| `src/store.ts` | Saved progress |
