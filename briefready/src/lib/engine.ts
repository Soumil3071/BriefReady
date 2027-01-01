import { overlaps, plain, splitPhrases } from "./phrases";
import { deliverableName, readAnswer, readListItem, readPhrase, toEvidence, type Hit } from "./rules";
import { FIELD_KEYS, LIST_FIELDS, type Assessment, type Evidence, type Field, type FieldKey, type Phrase, type Project, type Value } from "./types";

type Found = { field: FieldKey; evidence: Evidence };
interface ReadSourceOptions { asked?: FieldKey[]; relaxed?: boolean; today?: Date }

/** "Deadline: 3 March" tells us which decision the line is about. */
const LABELS: [RegExp, FieldKey][] = [
  [/^(?:project|deliverables?|what (?:we|i) need)$/i, "deliverable"],
  [/^(?:pages?|sitemap)$/i, "pages"],
  [/^(?:features?|functionality)$/i, "features"],
  [/^(?:content|content owner)$/i, "content"],
  [/^(?:deadline|due(?: date)?|launch date|timeline)$/i, "deadline"],
  [/^(?:budget|price)$/i, "budget"],
  [/^(?:definition of done|done when|acceptance criteria)$/i, "done"],
  [/^(?:limits?|constraints?|requirements?)$/i, "limits"],
  [/^(?:style|look(?: and feel)?|design)$/i, "style"],
];

/** Lines that name their decision, by label or by the number of a question we asked. */
function labelledLines(original: string, asked: FieldKey[] = []) {
  const found: { field: FieldKey; start: number; end: number }[] = [];
  for (const line of plain(original).matchAll(/[^\n\r]+/g)) {
    const numbered = line[0].match(/^\s*(?:q(?:uestion)?\s*)?(\d{1,2})\s*[.):](?:\s+|(?=[^\s\d]))(?=\S)/i);
    const byNumber = numbered ? asked[Number(numbered[1]) - 1] : undefined;
    const label = line[0].match(/^\s*(?:(?:[-*\u2022]|\d{1,2}[.)])\s+)?([a-z][a-z ]{2,24}?)\s*[:\u2013]\s*(?=\S)/i);
    const byLabel = label ? LABELS.find(([re]) => re.test(label[1].trim()))?.[1] : undefined;
    const field = byLabel ?? byNumber;
    const skip = byLabel ? label![0].length : (numbered?.[0].length ?? 0);
    if (field) found.push({ field, start: line.index + skip, end: line.index + line[0].trimEnd().length });
  }
  return found;
}

/** Short lines under a heading such as "A solution must:" or "The site should include:". */
function requiredItems(original: string) {
  const items: { start: number; end: number }[] = [];
  let inList = false;
  for (const line of plain(original).matchAll(/[^\n\r]*(?:\r?\n|$)/g)) {
    const text = line[0].trim();
    if (/\b(?:must|should|needs? to|has to|includes?|including|able to|features?|requirements?)(?: (?:have|be able to|include))?\s*:$/i.test(text)) { inList = true; continue; }
    if (!inList) continue;
    if (!text) { if (items.length && items[items.length - 1].end >= line.index - 3) inList = false; continue; }
    if (text.endsWith(":") || text.length > 120) { inList = false; continue; }
    const lead = line[0].match(/^\s*(?:(?:[-*\u2022]|\d{1,2}[.)])\s+)?/)![0].length;
    items.push({ start: line.index + lead, end: line.index + line[0].trimEnd().length });
  }
  return items;
}

/** Steps 1 and 2 of the plan: split into phrases, then run the rules on each one. */
function readSource(text: string, source: number, opts: ReadSourceOptions = {}): Found[] {
  const lines = labelledLines(text, opts.asked);
  const found: Found[] = [];
  const keep = (hit: Hit, offset: number) =>
    found.push({ field: hit.field, evidence: toEvidence(hit, source, text, offset, "rule") });

  for (const line of lines)
    for (const hit of readAnswer(line.field, text.slice(line.start, line.end), opts.today)) keep(hit, line.start);

  for (const phrase of splitPhrases(text, source)) {
    if (phrase.smallTalk) continue;
    const line = lines.find((l) => l.start < phrase.end && phrase.start < l.end);
    // The label already settled the start of this line. Later sentences can still add a clear date or budget.
    if (line && phrase.start <= line.start) continue;
    for (const hit of readPhrase(phrase.text, opts))
      if (!line || (hit.field !== line.field && hit.status === "confirmed" && (hit.field === "deadline" || hit.field === "budget"))) keep(hit, phrase.start);
  }
  // A required line that no other rule understood is still something the client asked for.
  for (const item of requiredItems(text))
    if (!found.some((f) => f.evidence.start < item.end && item.start < f.evidence.end)) keep(readListItem(text.slice(item.start, item.end)), item.start);
  return found;
}

/** Remove repeats, and passing mentions once there is a clear request. */
function tidy(key: FieldKey, list: Evidence[]): Evidence[] {
  let kept = list;
  if (key === "deliverable") {
    const isChoice = (e: Evidence) => e.reason?.includes("option");
    if (kept.some((e) => e.status === "confirmed")) kept = kept.filter((e) => e.status === "confirmed" || isChoice(e));
    else if (!kept.some(isChoice)) kept = kept.slice(0, 1);
  }
  const seen = new Set<string>();
  return kept.filter((e) => {
    const id = key === "deliverable" ? deliverableName(e.quote) : plain(e.quote).toLowerCase().trim();
    return seen.has(id) ? false : (seen.add(id), true);
  });
}

function addAll(fields: Record<FieldKey, Field>, found: Found[]): Record<FieldKey, Field> {
  return Object.fromEntries(
    FIELD_KEYS.map((key) => {
      const extra = found.filter((f) => f.field === key).map((f) => f.evidence);
      return [key, { ...fields[key], evidence: tidy(key, [...fields[key].evidence, ...extra]) }];
    }),
  ) as Record<FieldKey, Field>;
}

export function readRequest(text: string, today = new Date()): Project {
  const empty = Object.fromEntries(FIELD_KEYS.map((key) => [key, { key, evidence: [] }])) as unknown as Record<FieldKey, Field>;
  return { sources: [text], fields: addAll(empty, readSource(text, 0, { today })) };
}

// ------------------------------------------------------------------ conflict check
/** True when two clear details cannot both be right. Covers page counts, dates and budgets. */
export function disagree(a?: Value, b?: Value): boolean {
  if (!a || !b) return false;
  if (a.kind === "count" && b.kind === "count") return a.n !== b.n;
  if (a.kind === "names" && b.kind === "count") return disagree(b, a);
  if (a.kind === "count" && b.kind === "names") return !(a.n === 1 && b.sections) && b.names.length > a.n;
  if (a.kind === "date" && b.kind === "date")
    return a.month !== b.month || a.day !== b.day || (!!a.year && !!b.year && a.year !== b.year);
  if (a.kind === "money" && b.kind === "money") {
    if (a.partial || b.partial) return false;
    if (a.currency !== b.currency && a.currency !== "?" && b.currency !== "?") return true;
    return a.low !== b.low || a.high !== b.high;
  }
  return false;
}

/** AI suggestions, and quotes where the rules and the AI disagree, wait for a person. */
export const needsCheck = (e: Evidence) => !e.accepted && (e.origin === "ai" || !!e.disputed);
export const evidenceStatus = (e: Evidence) => (needsCheck(e) ? "unclear" : e.status);

/** Step 4 of the plan: code, never the AI, sets the status of a decision. */
export function assess(field: Field): Assessment {
  const { key } = field;
  if (!field.evidence.length) return { status: "missing" };
  // An unchecked quote is only a suggestion. It never changes the status of what is already settled.
  const evidence = field.evidence.filter((e) => !needsCheck(e));
  if (!evidence.length) return { status: "unclear", reason: field.evidence.some((e) => e.disputed) ? "The rules and the AI disagree, so check it first" : "Found by the AI, so check it first" };
  const clear = evidence.filter((e) => evidenceStatus(e) === "confirmed");
  const vague = evidence.find((e) => evidenceStatus(e) === "unclear");

  for (let i = 0; i < clear.length; i++)
    for (let j = i + 1; j < clear.length; j++)
      if (disagree(clear[i].value, clear[j].value))
        return { status: "unclear", reason: "The client gave two different answers", conflict: [clear[i], clear[j]] };

  const vagueReason = vague?.reason;
  if (!clear.length) return { status: "unclear", reason: vagueReason };

  if (key === "pages") {
    const names = new Set(clear.flatMap((e) => (e.value?.kind === "names" ? e.value.names : [])));
    const count = clear.flatMap((e) => (e.value?.kind === "count" ? [e.value.n] : []))[0];
    if (count && count > 1 && !names.size && clear.every((e) => e.value)) return { status: "unclear", reason: "A page count, but no page names" };
    const fromRequest = clear.every((e) => e.source === 0 && e.origin === "rule");
    if (!count && names.size === 1 && fromRequest) return { status: "unclear", reason: "Only one page is named" };
    if (count && names.size && names.size < count && count > 1) return { status: "unclear", reason: `${names.size} of ${count} pages are named` };
  }
  if (key === "content") {
    const covers = (k: "text" | "images") => clear.some((e) => e.value?.kind === "content" && e.value[k]);
    if (!covers("text")) return { status: "unclear", reason: "It does not say who provides the text" };
    if (!covers("images")) return { status: "unclear", reason: "It does not say who provides the images" };
  }
  // An exact date or amount settles the matter, even if the client also wrote "ASAP".
  const exactWins = key === "deadline" || key === "budget" || key === "content";
  if (vague && !exactWins) return { status: "unclear", reason: vagueReason };
  return { status: "confirmed" };
}

// --------------------------------------------------------------- client reply loop
export interface ReplyResult { project: Project; changed: FieldKey[]; kept: FieldKey[] }

/** Read a reply with the same rules, then update only what it actually answers. */
export function applyReply(project: Project, reply: string, asked: FieldKey[], today = new Date()): ReplyResult {
  const source = project.sources.length;
  const found = readSource(reply, source, { asked, relaxed: true, today });
  const fields = { ...project.fields };
  const changed: FieldKey[] = [];
  const kept: FieldKey[] = [];

  for (const key of FIELD_KEYS) {
    const fresh = tidy(key, found.filter((f) => f.field === key).map((f) => f.evidence));
    if (!fresh.length) continue;
    const field = fields[key];
    if (field.userValue !== undefined) { kept.push(key); continue; }

    const before = assess(field);
    const clear = fresh.some((e) => e.status === "confirmed");
    let evidence: Evidence[];
    if (before.status === "confirmed") {
      // A settled decision only changes if the reply adds a clear detail. A different
      // date, budget or page count then shows up as a conflict, and we do not pick a side.
      if (!clear) continue;
      evidence = [...field.evidence, ...fresh.filter((e) => e.status === "confirmed")];
    } else if (!clear) {
      evidence = [...field.evidence, ...fresh];
    } else if (before.conflict) {
      evidence = fresh;
    } else {
      // The clear answer replaces the vague wording. Clear details from before stay.
      evidence = [...field.evidence.filter((e) => evidenceStatus(e) === "confirmed"), ...fresh];
    }
    evidence = tidy(key, evidence);
    if (evidence.length === field.evidence.length && evidence.every((e, i) => e === field.evidence[i])) continue;
    const replaced = [...(field.replaced ?? []), ...field.evidence.filter((e) => !evidence.includes(e))];
    fields[key] = { ...field, evidence, replaced };
    changed.push(key);
  }
  return { project: { sources: [...project.sources, reply], fields, asked: undefined }, changed, kept };
}

// ------------------------------------------------------- links made by a person or AI
/** Link a phrase to a decision. The quote is copied from the source and the status is set here. */
export function linkPhrase(project: Project, key: FieldKey, phrase: Phrase, origin: "user" | "ai", today = new Date()): Project {
  const text = project.sources[phrase.source];
  const fresh = readAnswer(key, text.slice(phrase.start, phrase.end), today).map((hit) =>
    toEvidence(hit, phrase.source, text, phrase.start, origin));
  const field = project.fields[key];
  return { ...project, fields: { ...project.fields, [key]: { ...field, evidence: tidy(key, [...field.evidence, ...fresh]) } } };
}

/**
 * Merge the AI's sorting with what the rules found. `picks` holds phrase numbers per section.
 * - Both agree: keep the quote and the status the rules gave it.
 * - Only the AI found it: add the client's words as a suggestion to check.
 * - The AI put the phrase somewhere else: keep the quote, but ask a person to decide.
 */
export function mergeSorting(project: Project, picks: Partial<Record<FieldKey, number[]>>, phrases: Phrase[], sorted: number, today = new Date()): Project {
  const placed = (key: FieldKey) => (picks[key] ?? []).flatMap((n) => phrases[n - 1] ?? []);
  let next: Project = { ...project, sorted };
  for (const key of FIELD_KEYS) {
    const field = project.fields[key];
    if (field.userValue !== undefined) continue;
    const evidence = field.evidence.map((e) => {
      // Numbered replies were matched to a question, so they are not up for debate.
      if (e.origin !== "rule" || e.source > 0 || e.accepted || placed(key).some((p) => overlaps(p, e))) return e;
      const elsewhere = FIELD_KEYS.some((k) => k !== key && placed(k).some((p) => overlaps(p, e)) && !project.fields[k].evidence.some((x) => placed(k).some((p) => overlaps(p, e) && overlaps(p, x))));
      return elsewhere ? { ...e, disputed: true } : e;
    });
    next = updateField(next, key, { evidence });

    const settled = !LIST_FIELDS.includes(key) && evidence.some((e) => evidenceStatus(e) === "confirmed");
    if (settled) continue;
    for (const phrase of placed(key))
      if (!evidence.some((e) => overlaps(e, phrase)) && !field.replaced?.some((e) => overlaps(e, phrase))) next = linkPhrase(next, key, phrase, "ai", today);
  }
  return next;
}

export function updateField(project: Project, key: FieldKey, patch: Partial<Field>): Project {
  return { ...project, fields: { ...project.fields, [key]: { ...project.fields[key], ...patch } } };
}

// -------------------------------------------------------------------- click to trace
export const allPhrases = (project: Project) => project.sources.flatMap((text, i) => splitPhrases(text, i));
export const wasReplaced = (project: Project, phrase: Phrase) =>
  FIELD_KEYS.some((key) => project.fields[key].replaced?.some((e) => overlaps(e, phrase)));
export const fieldsUsing = (project: Project, phrase: Phrase): FieldKey[] =>
  FIELD_KEYS.filter((key) => project.fields[key].evidence.some((e) => overlaps(e, phrase)));
