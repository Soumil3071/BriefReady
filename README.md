# BriefReady

Turn a client's message into a brief, without guessing. Paste one project request and get an editable draft brief, a deliverables checklist and questions for the client. Every point is Confirmed, Unclear or Missing.

Team: Vinayak Moudgil, Soumil Bhagat, Jai Mittal

Live site: https://brief-ready-taupe-psi.vercel.app

## Run it

The app is in the `briefready` folder. It needs Node.js 20.9 or newer.

```
cd briefready
npm install
npm run build
npm start
```

Open http://localhost:3000. Use `npm run dev` while coding. There is no database and no account.

On Windows you can also double-click `briefready/start-demo.cmd`.

The AI is optional. To turn it on, copy `briefready/.env.example` to `briefready/.env`, fill in the two Cloudflare values and restart. Without them, the AI button stays hidden.

## How it works

AI reads and sorts, code checks, and every point links back to the client's words.

1. `phrases.ts` splits the message into numbered phrases and remembers their exact positions.
2. `rules.ts` finds clear details straight away, so there are results on screen at once. It also spots vague words, dates, budgets and conflicts.
3. If the user chooses "Read with AI", Qwen reads the numbered phrases and returns only numbers: which phrases belong in which section. `ai-prompt.ts` rejects anything else.
4. `engine.ts` merges the two. It copies each quote from the original message and sets the status. If only the AI found a line, or the two disagree, a person must say yes before it counts.
5. `outputs.ts` fills fixed templates for the brief, checklist and questions.

Without AI, or if it fails, steps 1, 2 and 5 still give a complete result. Details typed by the user say "Added by you" and never look like the client's words.

All of these files are in `briefready/src/lib`. The screens are in `briefready/src/components`.

## Three improvements

- **Click to trace:** select a quote to highlight its line in the message, in the colour of its section. Select a phrase to see its section. Unused phrases say "Not used" and can be linked by hand.
- **Conflict check:** two different page counts, dates or budgets are shown together, and the client is asked which one is right.
- **Client reply loop:** paste the client's answer, numbered or not, and the open decisions update with the reply as the source.

## Tests

Run these inside the `briefready` folder.

```
npm test                 rules, sample requests, replies and AI limits
npm run typecheck
npm run check:browser    full walk through in Edge, with the app running
npm run check:ai         accuracy of the real AI, with the app running and a key set
```

`briefready/tests/requests.ts` holds 41 requests and our own answers. The main measure is false confirmations: details marked Confirmed that the client did not state. Four use wording from real public job posts. We wrote the other requests and all the rules, so this is a check against mistakes, not proof of accuracy on real messages.

## Limits

- The rules read English only, and unusual wording can be missed. Missed phrases stay visible as "Not used".
- In our test of 10 made-up messages, the AI found all 20 answers the rules missed and made 3 wrong picks. The slowest took 4 seconds. Longer real posts took up to 10. Every AI pick needs the user's approval.
- It reads one message at a time and does not know what was agreed earlier, so follow-ups such as "change the second option" need their context pasted in too.
- It is made for things that get built. Service work, such as marketing, needs different questions.
- It cannot tell speakers apart in a call transcript. Paste only the client's lines.
- Conflicts are checked for page counts, dates and budgets only.
- The AI uses a free daily allowance that all visitors share. When it runs out, the rules still work.
- We tried running a small model in the browser first. Qwen3 1.7B missed most answers, and a test laptop froze while running Qwen3.5 2B, so we moved the AI to a server.
- Work is saved in one browser only. "Start over" deletes it.

## Privacy

"Read without AI" keeps the message in the browser. "Read with AI" sends its text through our server to Cloudflare Workers AI, and the start page says so next to the button. We do not store or log it. Cloudflare says it does not keep it after answering or use it to train AI models.

## Other files

- `BriefReady_Plan.pdf` is our Round 1 plan. Some choices have changed since, such as running the AI on a server.

## Disclosure

- **AI model in the product:** Qwen3.8 27B on Cloudflare Workers AI.
- **Libraries:** Next.js, React, TypeScript, Tailwind CSS, Zod and Lucide icons. Vitest and Playwright for tests.
- **Fonts:** Instrument Sans and Newsreader (SIL Open Font License).
- **AI assistance:** Claude Code (Claude Opus 5.6) wrote most of the code, tests and this file from our plan.
