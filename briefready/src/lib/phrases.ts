import type { Phrase } from "./types";

// Full stops after these do not end a sentence.
const ABBREVIATION = /(?:^|[\s(])(?:rs|e\.g|i\.e|approx|mr|mrs|ms|dr|vs|no|st|inc|ltd|\d{1,2})$/i;

// Places inside a sentence where a new thought starts.
const CLAUSE =
  /,?\s+(?=but\s)|,\s+(?=(?:and\s+)?(?:i|we|you|it|our|my|please|also|plus|so|maybe|perhaps|possibly|probably|ideally|hopefully|quickly|asap|urgently|as soon|if possible|not sure|must|needs?|the budget|budget|deadline|the deadline)\b)|\s+(?=and\s+(?:i|we|you|it|our|my|please|also|the budget|the deadline)\b)/gi;

const SMALL_TALK =
  /^(?:(?:hi|hello|hey|dear|hiya|good (?:morning|afternoon|evening))(?:\s+(?:there|team|all|everyone|sir|[A-Z]\w+)){0,2}|(?:thanks|thank you|many thanks|regards|kind regards|best|cheers|best regards|nice to meet|hope (?:you|this)|looking forward)\b[^\d]{0,45})[\s,.!]*$/;

/** Curly apostrophes become straight ones. The length stays the same, so positions still match. */
export const plain = (s: string) => s.replace(/[\u2018\u2019]/g, "'");

export function splitPhrases(original: string, source = 0): Phrase[] {
  const text = plain(original);
  const cuts = new Set<number>([0, text.length]);
  for (const m of text.matchAll(/[\n\r;]+/g)) cuts.add(m.index + m[0].length);
  for (const m of text.matchAll(/[.!?]+(?=\s|$)/g)) {
    const lineStart = text.lastIndexOf("\n", m.index) + 1;
    const before = text.slice(lineStart, m.index);
    const isShort = ABBREVIATION.test(before);
    // "1." is a list marker at the start of a line, but "by March 15." ends a sentence.
    const isNumber = /\d$/.test(before);
    if (m[0] === "." && isShort && (!isNumber || /^\s*\d{1,2}$/.test(before))) continue;
    cuts.add(m.index + m[0].length);
  }
  for (const m of text.matchAll(CLAUSE)) cuts.add(m.index + m[0].length);

  const points = [...cuts].sort((a, b) => a - b);
  const phrases: Phrase[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    let start = points[i];
    let end = points[i + 1];
    const lead = text.slice(start, end).match(/^\s*(?:(?:[-*\u2022]|\d{1,2}[.)])\s+)?/)![0];
    start += lead.length;
    while (end > start && /\s/.test(text[end - 1])) end--;
    if (!/[\p{L}\p{N}]/u.test(text.slice(start, end))) continue;
    const n = phrases.length + 1;
    phrases.push({
      id: `${source}:${n}`, source, n, start, end,
      text: original.slice(start, end),
      smallTalk: SMALL_TALK.test(text.slice(start, end).replace(/^(\w)/, (c) => c.toLowerCase())),
    });
  }
  return phrases;
}

/** "The website should include:" only introduces a list. */
export const isLeadIn = (p: Phrase) => /:\s*$/.test(p.text);

export const overlaps = (a: { source: number; start: number; end: number }, b: { source: number; start: number; end: number }) =>
  a.source === b.source && a.start < b.end && b.start < a.end;
