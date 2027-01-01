import { assess, evidenceStatus, needsCheck } from "./engine";
import { FIELD_KEYS, type Evidence, type Field, type FieldKey, type Project } from "./types";

/**
 * Step 5 of the plan: fixed templates. Every sentence here was written by us,
 * every quote was copied from the client, and nothing was written by an AI.
 */
export const FIELD_NAMES: Record<FieldKey, string> = {
  deliverable: "What to build", pages: "Pages", features: "Features", content: "Who provides content",
  deadline: "Deadline", budget: "Budget", done: "When it is done", limits: "Limits", style: "Style",
};
const TBC = "To be confirmed";
const quote = (e: Evidence) => `"${e.quote.replace(/\s+/g, " ").trim()}"`;
const list = (items: string[]) => items.join(", ");

/** AI picks that nobody has checked never reach the brief, the checklist or the questions. */
const checked = (field: Field): Field => ({ ...field, evidence: field.evidence.filter((e) => !needsCheck(e)) });

/** Most urgent first: without the early ones, work cannot start or be priced. */
const QUESTION_ORDER: FieldKey[] = ["deliverable", "deadline", "pages", "features", "content", "budget", "done", "limits", "style"];

const PLAIN_QUESTION: Record<FieldKey, string> = {
  deliverable: "What exactly would you like us to make?",
  deadline: "What date do you need it finished by?",
  pages: "Which pages or screens do you need?",
  features: "What should people be able to do with it?",
  content: "Who will provide the text and the images?",
  budget: "What budget have you set for this?",
  done: "What has to be true for you to call this finished?",
  limits: "Is there anything we must use or avoid, such as a platform, language or device?",
  style: "Can you share two or three examples you like the look of?",
};

export interface Question { key: FieldKey; text: string; conflict: boolean }

function questionFor(original: Field): Question | null {
  const field = checked(original);
  const { key } = field;
  if (field.userValue !== undefined) return null;
  const a = assess(field);
  if (a.status === "confirmed") return null;
  if (a.conflict)
    return { key, conflict: true, text: `You mentioned both ${quote(a.conflict[0])} and ${quote(a.conflict[1])}. Which one is right?` };
  if (a.status === "missing") return { key, conflict: false, text: PLAIN_QUESTION[key] };
  const vague = field.evidence.filter((e) => evidenceStatus(e) === "unclear");
  if (!vague.length) {
    const has = list(field.evidence.map(quote));
    if (key === "pages") return { key, conflict: false, text: `You mentioned ${has}. Can you list the name of every page?` };
    if (key === "content") return { key, conflict: false, text: `You mentioned ${has}. Who will provide ${a.reason?.includes("images") ? "the images" : "the text"}?` };
    return { key, conflict: false, text: PLAIN_QUESTION[key] };
  }
  const said = list(vague.slice(0, 3).map(quote));
  const ask: Record<FieldKey, string> = {
    deliverable: "Can you confirm exactly what you would like us to make?",
    deadline: "What exact date do you need it finished by?",
    pages: "Which pages or screens do you need, by name?",
    features: "Can you confirm exactly what people should be able to do with it?",
    content: "Who will provide the text, and who will provide the images?",
    budget: "What is the total budget, or the most you can spend?",
    done: "What can we both check to agree that it is finished?",
    limits: "Is that a firm requirement?",
    style: "Can you share two or three examples you like the look of?",
  };
  return { key, conflict: false, text: `You mentioned ${said}. ${ask[key]}` };
}

export function questions(project: Project): Question[] {
  const all = QUESTION_ORDER.flatMap((key) => questionFor(project.fields[key]) ?? []);
  return [...all.filter((q) => q.conflict), ...all.filter((q) => !q.conflict)];
}

export function questionsText(items: Question[]): string {
  if (!items.length) return "Nothing left to ask. Every decision has an answer.";
  return ["Thanks for your message. Before we start, could you help with these points? You can reply by number.", "",
    ...items.map((q, i) => `${i + 1}. ${q.text}`)].join("\n");
}

/** The value shown in the brief. Only confirmed wording is stated as agreed. */
function briefLine(original: Field): string {
  const field = checked(original);
  if (field.userValue !== undefined) return `${field.userValue.trim()} (added by us, not stated by the client)`;
  const a = assess(field);
  if (a.status === "missing") return TBC;
  if (a.conflict) return `${TBC}. The client said both ${quote(a.conflict[0])} and ${quote(a.conflict[1])}`;
  const clear = field.evidence.filter((e) => evidenceStatus(e) === "confirmed");
  if (a.status === "confirmed") return list(clear.map(quote));
  const vague = field.evidence.filter((e) => evidenceStatus(e) === "unclear");
  const reason = a.reason ? ` (${a.reason.charAt(0).toLowerCase()}${a.reason.slice(1)})` : "";
  if (!vague.length) return `${list(clear.map(quote))}. Rest ${TBC.toLowerCase()}${reason}`;
  const open = `${TBC}. The client said ${list(vague.map(quote))}${reason}`;
  return clear.length ? `${list(clear.map(quote))}. Also ${open.charAt(0).toLowerCase()}${open.slice(1)}` : open;
}

export function briefText(project: Project): string {
  const open = questions(project).length;
  return [
    "PROJECT BRIEF (DRAFT)",
    'Words in "quotes" are the client\'s own.',
    "",
    ...FIELD_KEYS.flatMap((key) => [FIELD_NAMES[key], briefLine(project.fields[key]), ""]),
    open ? `Still to confirm with the client: ${open} ${open === 1 ? "point" : "points"}` : "Every decision has an answer",
  ].join("\n");
}

export function checklistText(project: Project): string {
  const f = project.fields;
  const section = (title: string, key: FieldKey, prefix = "") => {
    const field = checked(f[key]);
    const a = assess(field);
    const items = field.userValue !== undefined
      ? [`${prefix}${field.userValue.trim()} (added by us)`]
      : a.conflict ? [] : field.evidence.filter((e) => evidenceStatus(e) === "confirmed").map((e) => `${prefix}${quote(e)}`);
    if (field.userValue === undefined && a.status !== "confirmed") items.push(`${TBC}${a.reason ? `: ${a.reason.charAt(0).toLowerCase()}${a.reason.slice(1)}` : ""}`);
    return [title, ...items.map((i) => `[ ] ${i}`), ""];
  };
  return [
    "DELIVERABLES CHECKLIST", "",
    ...section("To deliver", "deliverable"),
    ...section("Pages", "pages"),
    ...section("Features", "features"),
    ...section("Content to collect or create", "content"),
    ...section("Must respect", "limits"),
    ...section("Sign-off", "done"),
  ].join("\n").trimEnd();
}
