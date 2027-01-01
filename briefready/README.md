# BriefReady

Turn a client's message into a brief, without guessing. Paste one project request and get an editable draft brief, a deliverables checklist and questions for the client. Every point is Confirmed, Unclear or Missing.

Team: Vinayak Moudgil, Soumil Bhagat, Jai Mittal

## Run it

Needs Node.js 20.9 or newer.

```
npm install
npm run build
npm start
```

Open http://localhost:3000. Use `npm run dev` while coding. There is no database and no account.

On Windows you can also double-click `start-demo.cmd`.

The AI is optional. To turn it on, copy `.env.example` to `.env`, fill in the two Cloudflare values and restart. Without them, the AI button stays hidden.

## How it works

1. `phrases.ts` splits the message into numbered phrases and remembers their exact positions.
2. `rules.ts` looks for dates, budgets, pages, features and vague words in each phrase.
3. `engine.ts` copies the quote from the original message and sets the status. It also checks for conflicts and reads client replies.
4. If the user agrees, an AI reads the phrases that were not used. It can only return phrase numbers, for decisions that are missing or are lists, such as features. `ai-prompt.ts` rejects anything else.
5. `outputs.ts` fills fixed templates for the brief, checklist and questions.

AI picks stay Unclear until the user checks them. Details typed by the user say "Added by you" and never look like the client's words.

All of these files are in `src/lib`. The screens are in `src/components`.

## Three improvements

- **Click to trace:** select a quote to see its phrase, or a phrase to see its decision. Unused phrases say "Not used" and can be linked by hand.
- **Conflict check:** two different page counts, dates or budgets are shown together, and the client is asked which one is right.
- **Client reply loop:** paste the client's answer, numbered or not, and the open decisions update with the reply as the source.

## Tests

```
npm test                 rules, sample requests, replies and AI limits
npm run typecheck
npm run check:browser    full walk through in Edge, with the app running
npm run check:ai         accuracy of the real AI, with the app running and a key set
```

`tests/requests.ts` holds 39 requests and our own answers. The main measure is false confirmations: details marked Confirmed that the client did not state. Four use wording from real public job posts. We wrote the other requests and all the rules, so this is a check against mistakes, not proof of accuracy on real messages.

## Limits

- The rules read English only, and unusual wording can be missed. Missed phrases stay visible as "Not used".
- In our test of 10 made-up messages, the AI found all 20 answers the rules missed, with no wrong picks. The slowest took 30 seconds. Real messages may do worse, so every pick still needs the user's approval.
- Conflicts are checked for page counts, dates and budgets only.
- The AI uses a free daily allowance that all visitors share. When it runs out, the rules still work.
- We tried running a small model in the browser first. Qwen3 1.7B missed most answers, and Qwen3.5 2B froze a test laptop, so we moved the AI to a server.
- Work is saved in one browser only. "Start over" deletes it.

## Privacy

Messages stay in the browser by default. Before the AI is used, we show the exact phrases that will be sent and ask for permission. They go through our server to Cloudflare Workers AI. We do not store or log them. Cloudflare says it does not keep them after answering or use them to train AI models.

## Disclosure

- **AI model in the product:** Qwen3.8 27B on Cloudflare Workers AI.
- **Libraries:** Next.js, React, TypeScript, Tailwind CSS, Zod and Lucide icons. Vitest and Playwright for tests.
- **Fonts:** Instrument Sans and Newsreader (SIL Open Font License).
- **AI assistance:** Claude Code (Claude Opus 5.6) wrote most of the code, tests and this file from our plan.
