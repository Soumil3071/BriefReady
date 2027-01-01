import type { Evidence, FieldKey, Value } from "./types";
import { plain } from "./phrases";

/**
 * The rules. Each one reads a single phrase and reports where a detail sits in it.
 * They lean towards Unclear: a wrong "Confirmed" is the worst mistake this product can make.
 */
export interface Hit {
  field: FieldKey;
  start: number;
  end: number;
  status: "confirmed" | "unclear";
  reason?: string;
  value?: Value;
}

const HEDGE =
  /\b(?:maybe|perhaps|possibly|probably|might|not (?:sure|certain|decided|fixed|final)|unsure|i (?:guess|think|suppose)|we think|thinking (?:of|about)|haven't decided|undecided|don't know|no idea|or something|tbd|tbc|if possible|ideally|could be|hopefully|considering|some kind of|some sort of|etc|and so on|up to you|you decide|your choice|whatever|anything (?:is|works)|doesn't matter|would be (?:nice|great|good)|depends)\b/i;
const STYLE_WORDS =
  "modern|clean|simple|nice|nicely|professional|sleek|minimal(?:ist)?|elegant|beautiful|cool|fresh|attractive|premium|unique|creative|user[- ]friendly|easy to use|stylish|classy|eye[- ]catching|good[- ]looking|catchy|trendy|fancy|high[- ]quality|intuitive|awesome|amazing|great looking|looks? (?:good|great|nice)|pretty|luxurious|standard|basic|easy to navigate|visually (?:appealing|engaging|pleasing)|seo[- ]friendly|fully functional|seamless(?:ly)?|smoothly";
const STYLE = new RegExp(`\\b(?:${STYLE_WORDS})\\b`, "gi");
const SPEED =
  /\b(?:asap|as soon as possible|as soon as you can|as quickly as possible|quickly|urgent(?:ly)?|soon|right away|immediately|no rush|no hurry|whenever|short notice|earliest|quick turnaround|in a hurry)\b/gi;
const LOOSE = /\b(?:some|a few|several|a couple|many|lots|things|stuff|good|better|best|properly|works? well|working well|happy|works? fine)\b/i;
const YES_ONLY = /^(?:yes|yeah|yep|ok|okay|sure|sounds good|fine|no problem)[\s.!]*$/i;

const NUMBER_WORDS: Record<string, number> = {
  single: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
};
const NUM = `\\d{1,3}|${Object.keys(NUMBER_WORDS).join("|")}`;
const toNumber = (s: string) => NUMBER_WORDS[s.toLowerCase()] ?? Number(s);

const isHedged = (t: string) => HEDGE.test(t);
const isVague = (t: string) => new RegExp(STYLE.source, "i").test(t) || new RegExp(SPEED.source, "i").test(t) || LOOSE.test(t);
const NEGATION = /\b(?:no|not(?! only| just)|don't|do not|doesn't|didn't|without|never|skip|avoid|isn't|aren't|won't|nothing)\b[^,.;]*$/i;
const EXISTING = /\b(?:already|currently|current|existing|right now|at the moment|these days|used to)\b/i;
/** "a shop or booking page" is a choice the client has not made yet. */
const isChoice = (before: string, quote: string, after: string) =>
  /\bor\s+(?:an?\s+|the\s+)?$/i.test(before) || /\bor\b/i.test(quote) || /^(?:\s*,[^.;]{0,40})?\s*,?\s*or\b/i.test(after);
const CHOICE_REASON = "The client gave more than one option";
const HEDGED_REASON = "The client does not sound certain";

// ---------------------------------------------------------------- deliverable
const DELIVERABLE =
  /\b(?:landing page|(?:(?:portfolio|business|company|restaurant|booking|e-?commerce|wedding|event|personal|static|informational|shopping|delivery|one[- ]page|single[- ]page)\s+)?(?:web\s?site|web\s?app|site|mobile app|app|application)|(?:online|shopify|woocommerce|web) (?:store|shop|course|portal)|crm|(?<=\b(?:need|want|build|create|make|design)\s+(?:a|an|my|our)\s+)(?:blog|portfolio|newsletter)(?!\s+(?:pages?|sections?|site|website))|web\s?shop|e-?commerce store|dashboard|logo|brochure|flyer|poster|banner|newsletter template|presentation|pitch deck|chat\s?bot|promo video|explainer video|booking system|(?<=\b(?:build|create|develop|design|make)\s+(?:(?:us|me)\s+)?(?:a|an)\s+)(?:[\w-]+\s+){0,3}(?:system|platform|tool|portal|marketplace|software|assistant|agent|bot|game|extension)|plugin|brand identity|menu card|business cards?)s?\b/gi;
const ASK =
  /\b(?:need|needs|want|wants|build|make|create|design|develop|looking for|redesign|rebuild|revamp|require|would like|'d like|help (?:me|us) with|set up|in search of|commission)\b/i;
const REDO = /\b(?:redesign|rebuild|revamp|update|redo|refresh|replace)\b/i;
const deliverableName = (s: string) => {
  const t = s.toLowerCase().replace(/[\s-]/g, "");
  if (/(?:website|site)s?$/.test(t)) return "website";
  if (/webapp/.test(t)) return "webapp";
  if (/app(?:lication)?s?$/.test(t)) return "app";
  return t.replace(/s$/, "");
};

function deliverable(t: string, bound: boolean): Hit[] {
  const found = [...t.matchAll(DELIVERABLE)];
  return found.flatMap((m, i): Hit[] => {
    const start = m.index, end = start + m[0].length;
    const before = t.slice(0, start), after = t.slice(end);
    if (/\blogin\b/i.test(after.slice(0, 7))) return [];
    const redo = REDO.test(before);
    if (/\b(?:current|existing|old|previous)\s+$/i.test(before) && !redo) return [];
    const sideMention =
      /(?:\b(?:my|our|their|his|her|your)|'s)\s+(?:\w+\s+)?$/i.test(before) ||
      /\b(?:like|from|on|of|to|similar to|(?<!looking )for)\s+(?:(?:the|a|an|this|that)\s+)?(?:\w+\s+)?$/i.test(before);
    const fragment = /^(?:(?:a|an|new|the|simple|modern|small|basic|nice)\s+)*$/i.test(before) && /^(?:\s+(?:for|with|needed|required|to|should|must|needs?|has to)\b|[\s.,!:]*$)/i.test(after);
    const next = found[i + 1], prev = found[i - 1];
    const choice =
      (next && /^\s*(?:,\s*)?or\s+(?:an?\s+|maybe\s+)?(?:\w+\s+)?$/i.test(t.slice(end, next.index))) ||
      (prev && /^\s*(?:,\s*)?or\s+(?:an?\s+|maybe\s+)?(?:\w+\s+)?$/i.test(t.slice(prev.index + prev[0].length, start)));
    let reason: string | undefined;
    if (choice) reason = "The client gave more than one option";
    else if (NEGATION.test(before)) reason = "Mentioned, but not clearly as something to build";
    else if (isHedged(t)) reason = HEDGED_REASON;
    else if (!bound && !redo && (sideMention || !(ASK.test(before) || fragment))) reason = "Mentioned, but not clearly as something to build";
    // Keep "revamp our" in the quote, so the brief does not read like a brand new project.
    const change = before.match(/\b(?:redesign|rebuild|revamp|update|redo|refresh|replace)\s+(?:(?:my|our|the|this|an?)\s+)?(?:(?:current|existing|old|whole|entire)\s+)?$/i);
    return [{ field: "deliverable", start: change ? change.index! : start, end, status: reason ? "unclear" : "confirmed", reason }];
  });
}

// ---------------------------------------------------------------------- pages
const PAGE_COUNT = new RegExp(
  `\\b(${NUM})(?:\\s*(?:-|\\u2013|to|or)\\s*(${NUM}))?[\\s-]+(?:(?:simple|main|separate|static|web|different|individual)\\s+)?page(?:r)?s?\\b(?!\\s+(?:of|document|pdf))(\\s+(?:web\\s?)?site)?`, "gi");
const PAGE_NAME =
  "(?:home(?:\\s?page)?|about(?:\\s+(?:us|me(?=\\s*(?:,|and\\b|page|$))))?(?!\\s+(?:\\d|the\\b|our\\b|my\\b|a\\b|one\\b|two\\b|three\\b|four\\b|five\\b|six\\b))|contact(?:\\s+us)?(?!\\s+(?:form|me|details|you|them)\\b)|menu|gallery|services?|shop|store|blog|pricing|prices|faqs?|portfolio|team|testimonials|reviews|bookings?(?!\\s+(?:system|form|feature|option))|products?|projects?|events?|news|locations?|careers|our story|(?:our\\s+|my\\s+)?work(?=\\s*(?:,|and\\b|&|pages?\\b|[.;]|$))|order(?!\\s+form))";
const PAGE_LIST = new RegExp(
  `\\b${PAGE_NAME}(?:\\s+pages?)?(?:\\s*(?:,\\s*and|,\\s*or|,|&|\\+|/|\\band\\b)\\s*(?:an?\\s+|the\\s+)?${PAGE_NAME}\\b(?:\\s+pages?)?)*(\\s+(?:pages?|sections?|tabs?))?`, "gi");

function pages(t: string, bound: boolean): Hit[] {
  const hits: Hit[] = [];
  for (const m of t.matchAll(PAGE_COUNT)) {
    const start = m.index, end = start + m[0].length, before = t.slice(0, start);
    if (NEGATION.test(before)) continue;
    const n = toNumber(m[1]);
    let reason: string | undefined;
    if (m[2]) reason = "A range, not a fixed number of pages";
    else if (/\b(?:about|around|roughly|approx\w*|at least|up to|maybe)\s*$|~\s*$/i.test(before)) reason = "An approximate number of pages";
    else if (isHedged(t)) reason = HEDGED_REASON;
    hits.push({ field: "pages", start, end, status: reason ? "unclear" : "confirmed", reason, value: reason ? undefined : { kind: "count", n } });
  }
  for (const m of t.matchAll(/\b(?:a few|few|some|several|multiple|a couple of|many)\s+(?:\w+\s+)?pages\b/gi))
    hits.push({ field: "pages", start: m.index, end: m.index + m[0].length, status: "unclear", reason: "No exact number or names" });

  for (const m of t.matchAll(PAGE_LIST)) {
    const start = m.index, end = start + m[0].length, before = t.slice(0, start);
    const names = [...m[0].matchAll(new RegExp(`\\b${PAGE_NAME}\\b`, "gi"))].map((x) =>
      x[0].toLowerCase().replace(/\s?page$/, "").replace(/\s+us$/, "").replace(/s$/, ""));
    const unique = [...new Set(names)];
    const named = /\b(?:pages?|sections?|tabs?)\b/i.test(m[0]) || /\b(?:pages|sections)\b(?:\s*(?:for|like|such as|called|named|are|should be|including|e\.g\.?|:|,))*\s*(?:(?:the|a|an)\s+)?$/i.test(before);
    if (!named && unique.length < 3 && !bound) continue;
    const negative = NEGATION.exec(before);
    if (negative) {
      hits.push({ field: "limits", start: negative.index, end, status: isHedged(t) ? "unclear" : "confirmed", reason: isHedged(t) ? HEDGED_REASON : undefined });
      continue;
    }
    let reason: string | undefined;
    if (/\b(?:like|such as|e\.g\.?|for example)\b[\s:]*(?:an?\s+|the\s+)?$/i.test(before) || /\betc\b/i.test(t.slice(end))) reason = "Examples, not a full list of pages";
    else if (isChoice(before, m[0], t.slice(end))) reason = CHOICE_REASON;
    else if (isHedged(t)) reason = HEDGED_REASON;
    hits.push({
      field: "pages", start, end, status: reason ? "unclear" : "confirmed", reason,
      value: reason ? undefined : { kind: "names", names: unique, sections: /\bsections?\b/i.test(m[0]) || /\bsections?\b/i.test(before) },
    });
  }
  return hits;
}

// ------------------------------------------------------------------- features
const FEATURE =
  /\b(?:(?:contact|enquiry|inquiry|order|feedback|registration|application|quote|booking)\s+forms?|online (?:booking|ordering|orders|payments?|reservations?)|(?:table |appointment )?(?:booking|reservation) (?:system|option|feature)s?|book (?:a table|an appointment|appointments|online)|payment (?:gateway|option|system|integration)s?|card payments?|accept payments|pay online|(?:user|customer) accounts?|log-?in|sign-?ups?|(?:product |site )?search (?:bar|box|function|feature|option)|(?:photo|image|picture|product) gallery|live chat|chat\s?bot|newsletter sign-?up|google maps?|location map|shopping (?:cart|basket)|checkout|admin (?:panel|dashboard|area)|content management system|cms|customer reviews|star ratings|push notifications?|email notifications?|(?:social media|instagram|facebook|whatsapp) (?:links?|buttons?|icons?|feed|chat|integration)|whatsapp (?:button|ordering)|dark mode|order tracking|delivery tracking|product filters?|wish\s?list|event calendar|file uploads?|language switcher|discount codes?|video player|(?:[\w-]+\s+){1,4}functionality|payments?(?=\s*,)|(?<=,\s*(?:and\s+)?)(?:payments?|tracking|notifications?|reviews?|search|chat|maps?)(?=\s*(?:,|and\b|[.;]|$)))\b/gi;
const PEOPLE_CAN =
  /(?:\b(?:customers?|users?|people|visitors?|guests?|clients?|students?|members?|patients?|they|admins?|staff|parents|buyers)\s+(?:can|could|should be able to|must be able to|to be able to|will be able to|are able to)|\b(?:lets?|allow(?:s|ing)?|enabl(?:e|es|ing)|easy for)\s+(?:my |our |the )?(?:customers?|users?|people|visitors?|guests?|clients?|students?|members?|buyers)(?:\s+to)?)\s+(?!to\b|be\b|find us\b|see that\b|have\b|get to\b|understand\b|feel\b|know\b)([^.;!?]+)/gi;

function features(t: string): Hit[] {
  const hits: Hit[] = [];
  const add = (start: number, end: number) => {
    const before = t.slice(0, start);
    const negative = NEGATION.exec(before);
    let reason: string | undefined;
    if (isHedged(t)) reason = HEDGED_REASON;
    else if (EXISTING.test(t)) reason = "This may describe something that already exists";
    if (negative) {
      hits.push({ field: "limits", start: negative.index, end, status: reason ? "unclear" : "confirmed", reason });
      return;
    }
    if (!reason && isVague(t.slice(start, end))) reason = "The wording is vague";
    hits.push({ field: "features", start, end, status: reason ? "unclear" : "confirmed", reason });
  };
  for (const m of t.matchAll(PEOPLE_CAN)) {
    const start = m.index + m[0].length - m[1].length;
    add(start, start + m[1].trimEnd().length);
  }
  for (const m of t.matchAll(FEATURE)) {
    const start = m.index, end = start + m[0].length;
    if (hits.some((h) => h.start <= start && end <= h.end)) continue;
    add(start, end);
    const hit = hits[hits.length - 1];
    if (hit.field === "features" && hit.status === "confirmed" && isChoice(t.slice(0, start), m[0], t.slice(end))) Object.assign(hit, { status: "unclear", reason: CHOICE_REASON });
  }
  for (const m of t.matchAll(/\b(?:some|cool|basic|usual|standard|extra|nice|other|all the|necessary|useful)\s+(?:\w+\s+)?features\b/gi))
    hits.push({ field: "features", start: m.index, end: m.index + m[0].length, status: "unclear", reason: "No specific features are named" });
  return hits;
}

// -------------------------------------------------------------------- content
const MATERIAL = "(?:text|copy|content|wording|photos?|pictures?|pics|images?|photography|logo|descriptions?|videos?|materials?|assets|everything)";
const MATERIALS = `\\b${MATERIAL}\\b(?:\\s*(?:,\\s*and|,|&|\\band\\b)\\s*(?:(?:source|provide|send|take|write|find|create|supply|share)\\s+)?(?:the\\s+|all\\s+|our\\s+|my\\s+)?${MATERIAL}\\b)*`;
const CLIENT_GIVES = new RegExp(
  `\\b(?:i|we)(?:'ll|'ve| will| can| shall| am going to| are going to)?\\s+(?:also\\s+|already\\s+)?(?:provide|send|share|give|supply|write|email|bring|have|got|upload|handle|prepare|take care of)\\b[^,;]*?${MATERIALS}`, "gi");
const BUILDER_GIVES = new RegExp(
  `\\b(?:you(?:'ll| will| can| should| to| would| need to| must)?\\s+(?:also\\s+|please\\s+)?|please\\s+)(?:write|provide|create|handle|supply|prepare|source|take)\\b[^,;]*?${MATERIALS}`, "gi");

function content(t: string): Hit[] {
  const hits: Hit[] = [];
  for (const re of [CLIENT_GIVES, BUILDER_GIVES])
    for (const m of t.matchAll(re)) {
      const list = m[0].match(new RegExp(`${MATERIALS}$`, "i"))?.[0] ?? "";
      const value: Value = {
        kind: "content",
        text: /text|copy|content|wording|descriptions?|materials?|everything/i.test(list),
        images: /photo|picture|pics|image|content|materials?|assets|everything/i.test(list),
      };
      let reason: string | undefined;
      if (isHedged(t)) reason = HEDGED_REASON;
      else if (/\b(?:no|not|don't|never|without|some|a few)\b/i.test(m[0])) reason = "The client may not have everything";
      else if (/^(?:can|could|would|will|do)\s+you\b/i.test(t) && t.trimEnd().endsWith("?")) reason = "The client asked, but did not decide";
      hits.push({ field: "content", start: m.index, end: m.index + m[0].length, status: reason ? "unclear" : "confirmed", reason, value: reason ? undefined : value });
    }
  for (const m of t.matchAll(/\b(?:content|text|photos?|images?)\s+(?:will be (?:provided|sent|ready)|(?:is|are) (?:ready|available))\b/gi))
    if (!hits.length) hits.push({ field: "content", start: m.index, end: m.index + m[0].length, status: "unclear", reason: "It does not say who will provide it" });
  return hits;
}

// ------------------------------------------------------------------- deadline
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const DATE = new RegExp(
  `\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTH})\\b(?:,?\\s+(\\d{4})\\b)?|\\b(${MONTH})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!\\s*(?:-|\\u2013|to)\\s*\\d)(?:,?\\s+(\\d{4})\\b)?|\\b(\\d{4})-(\\d{2})-(\\d{2})\\b|\\b(\\d{1,2})[/.](\\d{1,2})[/.](\\d{4})\\b`, "gi");
const DAY = "(?:mon|tues|wednes|thurs|fri|satur|sun)day";
const RELATIVE = new RegExp(
  `\\b(?:(?:by|before|in|within|until)\\s+(?:the\\s+)?)?(?:(?:(?:early|mid|late)[\\s-]+|(?:the\\s+)?(?:end|start|middle|beginning) of\\s+(?:the\\s+|this\\s+|next\\s+)?)(?:week|month|year|${MONTH})|(?:next|this|coming)\\s+(?:week(?:end)?|month|year|summer|winter|spring|autumn|${DAY})|(?<=(?:by|before|in|within|until)\\s+(?:the\\s+)?)(?:today|tonight|tomorrow|${DAY}|${MONTH}|summer|winter|spring|autumn|christmas|diwali|new year|eid|easter|holi|weekend|(?:\\d+|a|an|one|two|three|four|five|six|a few|a couple of|${NUM})\\s*(?:-|to|or)?\\s*(?:\\d+\\s+)?(?:hours?|days?|weeks?|months?))|tomorrow)\\b`, "gi");
const DUE = /\b(?:by|before|deadline|due|launch(?:ing)?|live|ready|finish(?:ed)?|deliver(?:ed|y)?|until|no later than|needed|need (?:it|this|everything)|completed?|done|want it)\b/i;
const PAST = /\b(?:since|opened|started|founded|established|launched|began|ago|last (?:week|month|year)|was|were|born|met|spoke|talked)\b/i;

function deadline(t: string, bound: boolean, relaxed: boolean, today: Date): Hit[] {
  if (PAST.test(t) && !/\bdeadline|due\b/i.test(t)) return [];
  const hits: Hit[] = [];
  for (const m of t.matchAll(DATE)) {
    let start = m.index;
    const end = start + m[0].length, before = t.slice(0, start);
    let day: number, month: number, year: number | undefined, mixed = false;
    if (m[1]) [day, month, year] = [+m[1], MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1, m[3] ? +m[3] : undefined];
    else if (m[4]) [day, month, year] = [+m[5], MONTHS.indexOf(m[4].slice(0, 3).toLowerCase()) + 1, m[6] ? +m[6] : undefined];
    else if (m[7]) [year, month, day] = [+m[7], +m[8], +m[9]];
    else {
      [day, month, year] = [+m[10], +m[11], +m[12]];
      if (month > 12) [day, month] = [month, day];
      else mixed = day <= 12 && day !== month;
    }
    const real = new Date(year ?? 2028, month - 1, day);
    const nextTo = /\b(?:by|before|until|deadline(?: is)?:?|due(?: on)?:?|live (?:by|on)|ready (?:by|on)|launch(?:ing)?(?: on)?|no later than)\s*(?:the\s+)?$/i;
    let reason: string | undefined;
    if (month < 1 || month > 12 || real.getMonth() !== month - 1 || real.getDate() !== day) reason = "This date does not exist";
    else if (mixed) reason = "Day and month could be read either way round";
    else if (year && real < new Date(today.getFullYear(), today.getMonth(), today.getDate())) reason = "This date has already passed";
    else if (isHedged(t) || /\b(?:around|about|roughly|approx\w*)\s*$/i.test(before)) reason = "An approximate date";
    else if (/\b(?:not|don't|never)\b/i.test(before)) reason = "The wording around this date is not clear";
    else if (/\b(?:start|begin|meet|call|talk|speak|discuss)(?:s|ing)?\b/i.test(before)) reason = "This looks like a start or meeting date";
    else if (/\b(?:i|we)(?:'ll| will| can)\s+(?:send|provide|share|give|pay|write|supply|email)\b/i.test(before)) reason = "This looks like the date the client will send something";
    else if (/\b(?:open(?:s|ing)?|event|wedding|party|exhibition|conference|festival|birthday|holiday)\b/i.test(t) && !nextTo.test(before)) reason = "This looks like an event date, not the deadline";
    else if (!bound && !relaxed && !DUE.test(t)) reason = "It is not clear that this date is the deadline";
    const lead = before.match(/\b(?:by|before|until|no later than)\s+(?:the\s+)?$/i);
    if (lead) start -= lead[0].length;
    const milestone = /\b(?:draft|first version|mock-?ups?|prototype|phase|preview|beta|sample)\b/i.test(before);
    if (milestone && !reason) reason = "This looks like a draft date, not the final deadline";
    hits.push({ field: "deadline", start, end, status: reason ? "unclear" : "confirmed", reason, value: reason ? undefined : { kind: "date", month, day, year, milestone } });
  }
  for (const m of t.matchAll(RELATIVE)) {
    const start = m.index, end = start + m[0].length;
    if (hits.some((h) => start < h.end && h.start < end) || /^(?:in|by) may$/i.test(m[0])) continue;
    hits.push({ field: "deadline", start, end, status: "unclear", reason: "No exact calendar date" });
  }
  for (const m of t.matchAll(SPEED)) {
    const start = m.index, end = start + m[0].length;
    if (/\b(?:loads?|loading|opens?|runs?|growing)\s+(?:\w+\s+)?$/i.test(t.slice(0, start))) continue;
    hits.push({ field: "deadline", start, end, status: "unclear", reason: "No exact calendar date" });
  }
  for (const m of t.matchAll(/(?<=\b(?:done|it|this|built|made|ready|finished)\s+)fast\b(?!\s+\w)/gi))
    hits.push({ field: "deadline", start: m.index, end: m.index + 4, status: "unclear", reason: "No exact calendar date" });
  return hits;
}

// --------------------------------------------------------------------- budget
const CURRENCY = "(?:₹|rs\\.?|inr|us\\$|\\$|usd|€|eur|£|gbp|aud|cad)";
const AMOUNT = "\\d[\\d,]*(?:\\.\\d+)?\\s*(?:k|lakhs?|lacs?|crores?|thousand|hundred|grand)?(?![\\w])";
const RANGE = `(?:\\s*(?:-|\\u2013|to|and)\\s*${CURRENCY}?\\s*${AMOUNT})?`;
const MONEY = new RegExp(
  `(?<!\\w)${CURRENCY}\\s*(${AMOUNT}|\\d[\\d,]*)${RANGE}|(?<![\\w.,])\\d[\\d,]*(?:\\.\\d+)?\\s*(?:k|lakhs?|lacs?|crores?|thousand|hundred|grand)?(?:\\s*(?:-|\\u2013|to)\\s*${AMOUNT})?\\s*(?:rupees|dollars|euros|pounds|usd|inr|eur|gbp|bucks|rs\\b|₹|€|£|/-)`, "gi");
const BARE_BUDGET = new RegExp(`(?<=\\b(?:budget|spend|afford)\\b[^.\\d]{0,20})\\d[\\d,]*(?:\\.\\d+)?\\s*(?:k|lakhs?|lacs?|crores?|thousand|hundred|grand)?${RANGE}(?![\\w/-]|\\s*(?:${MONTH}|days?|weeks?|months?|pages?)\\b)`, "gi");
const BUDGET_CUE = /\b(?:budget|spend|spending|afford|(?:i|we) can pay|willing to pay|cost (?:no )?more than|go up to|pay you|for the (?:whole )?(?:project|website|site|job|work|app))\b/i;
const PRICE_CUE = /\b(?:each|sell|sells|selling|price[sd]?|costs?|starts? at|starting at|per (?:item|person|cake|plate|kg|piece|night)|free|orders? (?:over|above)|discount|entry|tickets?|revenue|earn|deposit from)\b/i;

function parseMoney(raw: string): { low: number; high: number; currency: string } {
  const s = raw.toLowerCase();
  const currency = /₹|(?:^|[^a-z])rs|inr|rupee|lakh|lac|crore|\/-/.test(s) ? "INR" : /€|eur/.test(s) ? "EUR" : /£|gbp|pound/.test(s) ? "GBP" : /\$|usd|dollar|buck|aud|cad/.test(s) ? "USD" : "?";
  const scale = (u?: string) => (!u ? 1 : /^(?:k|thousand|grand)/.test(u) ? 1e3 : /^la/.test(u) ? 1e5 : /^cr/.test(u) ? 1e7 : u === "hundred" ? 100 : 1);
  const nums = [...s.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(k|lakh|lac|crore|thousand|hundred|grand)?/g)].map((m) => ({ n: Number(m[1].replace(/,/g, "")), u: m[2] }));
  const last = nums[nums.length - 1];
  const first = nums[0];
  const high = last.n * scale(last.u);
  const low = first.n * scale(first.u ?? (nums.length > 1 && first.n < last.n ? last.u : undefined));
  return { low, high, currency };
}

function budget(t: string, bound: boolean, relaxed: boolean): Hit[] {
  const hits: Hit[] = [];
  const found = [...t.matchAll(MONEY), ...t.matchAll(BARE_BUDGET)];
  if (bound && !found.length) found.push(...t.matchAll(/(?<![\w.])\d[\d,]*(?:\.\d+)?\s*(?:k|lakhs?|lacs?|crores?|thousand)?(?:\s*(?:-|\u2013|to)\s*\d[\d,]*\s*(?:k|lakhs?|thousand)?)?(?![\w])/gi));
  for (const m of found) {
    const start = m.index, end = start + m[0].trimEnd().length, before = t.slice(0, start);
    if (hits.some((h) => start < h.end && h.start < end)) continue;
    const cue = bound || BUDGET_CUE.test(t);
    if (!cue && PRICE_CUE.test(t)) continue;
    const partial = /\b(?:deposit|advance|upfront|up front|already paid|monthly|hosting|domain)\b|\b(?:per|an?|every)\s+(?:month|hour|day|week|year)\b/i.test(t);
    let reason: string | undefined;
    if (!cue && !relaxed) reason = "It is not clear that this amount is the budget";
    else if (partial) reason = "This may not be the full project budget";
    else if (/\b(?:around|about|roughly|approx\w*|near|close to|somewhere|like|at least|from)\s*$|~\s*$/i.test(before) || /^\s*(?:or so|ish|approx)/i.test(t.slice(end))) reason = "An approximate amount";
    else if (isHedged(t)) reason = HEDGED_REASON;
    else if (/\b(?:not|don't|can't|cannot|never|isn't)\b(?!\s+(?:more|(?:spend|cost|pay) more|go (?:over|above)|exceed))/i.test(before)) reason = "The wording around this amount is not clear";
    hits.push({ field: "budget", start, end, status: reason ? "unclear" : "confirmed", reason, value: reason ? undefined : { kind: "money", ...parseMoney(m[0]), partial } });
  }
  if (!hits.length)
    for (const m of t.matchAll(/\b(?:cheap(?:ly)?|affordable|(?:low|tight|small|limited|flexible|reasonable|decent) (?:budget|price|cost)|not too expensive|inexpensive|budget[- ]friendly|how much (?:will|would|does|do|is)[^?.,]*|what (?:will|would|does) (?:it|this) cost|budget)\b/gi))
      hits.push({ field: "budget", start: m.index, end: m.index + m[0].length, status: "unclear", reason: /^(?:how|what)/i.test(m[0]) ? "The client asked for a price and gave no budget" : "No amount is given" });
  return hits;
}

// ------------------------------------------------------- done, limits and style
const DONE =
  /\b(?:(?:done|finished|completed?|successful|approved?|accepted|signed off)\s+(?:when|once|only when|only if)\s+[^.;!?]+|(?:definition of done|acceptance criteria|success (?:looks like|is|means))\b[^.;!?]*)/gi;

function done(t: string): Hit[] {
  return [...t.matchAll(DONE)].map((m) => {
    const reason = isHedged(t) ? HEDGED_REASON : isVague(m[0]) ? "This cannot be checked with a clear yes or no" : undefined;
    return { field: "done", start: m.index, end: m.index + m[0].trimEnd().length, status: reason ? "unclear" : "confirmed", reason };
  });
}

const LANGUAGE = "(?:english|hindi|punjabi|tamil|telugu|marathi|bengali|gujarati|urdu|kannada|malayalam|spanish|french|german|arabic|chinese|italian|portuguese|dutch|japanese|korean)";
const LIMIT = new RegExp(
  `\\b(?:wordpress|shopify|wix|squarespace|webflow|woocommerce|laravel|next\\.?js|react native|react|flutter|mobile[- ](?:friendly|first|responsive)|responsive|(?:works?|run|look) (?:well |good |properly )?on (?:mobiles?|phones?|iphones?|android|tablets?|desktops?)(?:(?:,| and|,? &) (?:mobiles?|phones?|iphones?|android|tablets?|desktops?|ios|laptops?))*|(?:on|across) (?:both )?(?:mobile|desktop)(?: devices)? and (?:mobile|desktop)(?: devices)?|wcag(?: [\\d.]+)?(?: aa?a?)?|gdpr|(?:in|both|support) (?:both )?${LANGUAGE}(?:(?:,|\\s+and|\\s+&)\\s+${LANGUAGE})*)\\b`, "gi");
const REFUSAL = /\b(?:(?:i|we) (?:don't|do not) want|(?:don't|do not) (?:include|use|add))\s+[^,.;!?]+|\bno (?:ads|adverts|pop-?ups|animations?|videos?|stock (?:photos?|images?)|subscriptions?|templates?|ai images?)\b/gi;

function limits(t: string): Hit[] {
  const hits: Hit[] = [];
  for (const m of t.matchAll(REFUSAL)) {
    const reason = isHedged(t) ? HEDGED_REASON : isVague(m[0]) ? "The wording is vague" : undefined;
    hits.push({ field: "limits", start: m.index, end: m.index + m[0].trimEnd().length, status: reason ? "unclear" : "confirmed", reason });
  }
  for (const m of t.matchAll(LIMIT)) {
    const start = m.index, end = start + m[0].length;
    if (hits.some((h) => h.start <= start && end <= h.end)) continue;
    const before = t.slice(0, start);
    const platform = /^(?:wordpress|shopify|wix|squarespace|webflow|woocommerce|laravel|next|react|flutter)/i.test(m[0]);
    const reason = isHedged(t) ? HEDGED_REASON
      : EXISTING.test(t) ? "This may describe something that already exists"
      : /\blike\b/i.test(before) || (platform && !/\b(?:on|in|using|use|with|must|built|be|a|want|need)\b/i.test(before)) ? "Mentioned, but not clearly as a requirement"
      : /\bor\b/i.test(t.slice(end, end + 5)) || /\bor\s+$/i.test(before) ? "The client gave more than one option" 
      : NEGATION.test(before) ? "The wording is not clear" : undefined;
    hits.push({ field: "limits", start, end, status: reason ? "unclear" : "confirmed", reason });
  }
  return hits;
}

const COLOUR = "(?:(?:dark|light|navy|royal|pastel|bright)\\s+)?(?:red|blue|green|yellow|orange|purple|pink|black|white|grey|gray|brown|beige|cream|gold|silver|teal|maroon|navy|turquoise)";
const COLOURS = new RegExp(`\\b${COLOUR}(?:\\s*(?:,\\s*and|,|&|\\band\\b)\\s*${COLOUR})*\\b(?:\\s+(?:colou?rs?|theme|palette))?|#[0-9a-f]{6}\\b`, "gi");
const LINK = /\b(?:https?:\/\/)?(?:www\.)?[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:com|in|org|net|io|co|uk|dev|design|shop|store)\b(?:\/[^\s,]*)?/gi;

function style(t: string): Hit[] {
  const hits: Hit[] = [];
  for (const m of t.matchAll(STYLE))
    hits.push({ field: "style", start: m.index, end: m.index + m[0].length, status: "unclear", reason: "Means different things to different people" });
  for (const m of t.matchAll(/\bfast\b(?=\s+\w|[\s.,!]*$)/gi))
    if (/\b(?:be|a|and|loads?|very|is)\s+$/i.test(t.slice(0, m.index)))
      hits.push({ field: "style", start: m.index, end: m.index + 4, status: "unclear", reason: "No target that can be measured" });
  if (/\b(?:colou?rs?|theme|palette|branding)\b/i.test(t) || /#[0-9a-f]{6}\b/i.test(t))
    for (const m of t.matchAll(COLOURS)) {
      const reason = isHedged(t) || /\bor\b/i.test(t) ? HEDGED_REASON : NEGATION.test(t.slice(0, m.index)) ? "The wording is not clear" : undefined;
      hits.push({ field: "style", start: m.index, end: m.index + m[0].length, status: reason ? "unclear" : "confirmed", reason });
    }
  const liked = /(?<!'d |would )\b(?:like|similar to|inspired by|references?:?|based on|same as)\s+(?:the\s+)?(?:(?:site|website|design|style|look)\s+(?:of|at|on)\s+)?$/i;
  for (const m of t.matchAll(LINK))
    if (liked.test(t.slice(0, m.index)))
      hits.push({ field: "style", start: m.index, end: m.index + m[0].length, status: isHedged(t) || NEGATION.test(t.slice(0, m.index)) ? "unclear" : "confirmed", reason: isHedged(t) ? HEDGED_REASON : undefined });
  if (!hits.some((h) => h.status === "confirmed"))
    for (const m of t.matchAll(/\b(?:look|looks|feel|something|style|design|vibe)\b[^,.]{0,15}\blike\s+([^,.;!?]+)/gi)) {
      const start = m.index + m[0].length - m[1].length;
      hits.push({ field: "style", start, end: start + m[1].trimEnd().length, status: "unclear", reason: "A reference without a link" });
    }
  return hits;
}

// ------------------------------------------------------------------ entry points
export interface ReadOptions { bound?: FieldKey; relaxed?: boolean; today?: Date }

/** Run every rule on one phrase. */
export function readPhrase(raw: string, { bound, relaxed = false, today = new Date() }: ReadOptions = {}): Hit[] {
  const t = plain(raw);
  return [
    ...deliverable(t, bound === "deliverable"),
    ...pages(t, bound === "pages"),
    ...features(t),
    ...content(t),
    ...deadline(t, bound === "deadline", relaxed, today),
    ...budget(t, bound === "budget", relaxed),
    ...done(t),
    ...limits(t),
    ...style(t),
  ];
}

/**
 * Used when we already know which decision a passage is about: a labelled line, a numbered
 * answer, a phrase the user linked, or a phrase the AI pointed to. The quote is the client's
 * words, and this code, not the AI, decides the status.
 */
export function readAnswer(field: FieldKey, raw: string, today = new Date()): Hit[] {
  const t = plain(raw);
  const own = readPhrase(t, { bound: field, relaxed: true, today }).filter((h) => h.field === field);
  // Lists and free text are quoted whole, so an item the rules do not know is not lost.
  const pageList = field === "pages" && !own.some((h) => h.value?.kind === "count" || /\bpages\b/i.test(t.slice(h.start, h.end)));
  const whole = field === "features" || field === "done" || field === "limits" || pageList;
  if (own.length && !whole) return own;
  const end = t.replace(/[\s.,;!]+$/, "").length;
  let reason: string | undefined;
  if (YES_ONLY.test(t)) reason = "The answer does not say what was decided";
  else if (isHedged(t)) reason = HEDGED_REASON;
  else if (t.trimEnd().endsWith("?")) reason = "The client replied with a question";
  // An answer typed under the wrong number must not become a confirmed detail.
  else if (field !== "deadline" && field !== "done" && deadline(t, true, true, today).some((h) => h.end - h.start > end * 0.6)) reason = "This looks like an answer about the deadline";
  else if (field !== "budget" && field !== "done" && budget(t, false, true).some((h) => h.end - h.start > end * 0.6)) reason = "This looks like an answer about the budget";
  else if (field === "deadline") reason = "No exact calendar date";
  else if (field === "budget") reason = "No amount is given";
  else if (field === "style") reason = "No link, colour or other detail to follow";
  else if (field === "content" && !/\b(?:i|we|you|us|me|ourselves|client)\b/i.test(t)) reason = "It does not say who will provide it";
  else if (field === "pages" && /\bpages\b/i.test(t) && /\d/.test(t)) reason = "No page names are given";
  else if (isVague(t)) reason = "The wording is vague";
  return [{ field, start: 0, end, status: reason ? "unclear" : "confirmed", reason,
    value: reason ? undefined
      : field === "content" ? { kind: "content", text: true, images: true }
      : field === "pages" ? { kind: "names", sections: false, names: t.slice(0, end).split(/\s*(?:,|&|\band\b|\+|\/)\s*/i).filter(Boolean).map((s) => s.toLowerCase()) }
      : undefined }];
}

/** One line of a list that the client introduced with "must:", "should include:" or similar. */
export function readListItem(raw: string): Hit {
  const t = plain(raw);
  const reason = isHedged(t) ? HEDGED_REASON : isVague(t) ? "The wording is vague" : /\bor\b/i.test(t) ? CHOICE_REASON : undefined;
  return { field: "features", start: 0, end: t.replace(/[\s.,;]+$/, "").length, status: reason ? "unclear" : "confirmed", reason };
}

/** Turn a hit into evidence by copying the quote from the untouched source text. */
export function toEvidence(hit: Hit, source: number, text: string, offset: number, origin: Evidence["origin"]): Evidence {
  const start = offset + hit.start, end = offset + hit.end;
  return { source, start, end, quote: text.slice(start, end), status: hit.status, reason: hit.reason, value: hit.value, origin };
}
export { deliverableName };
