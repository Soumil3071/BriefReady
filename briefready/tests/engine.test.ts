import { describe, expect, it } from "vitest";
import { allPhrases, applyReply, assess, evidenceStatus, fieldsUsing, linkPhrase, mergeSorting, needsCheck, readRequest, updateField } from "../src/lib/engine";
import { briefText, checklistText, questions } from "../src/lib/outputs";
import { parsePicks } from "../src/lib/ai-prompt";
import { splitPhrases } from "../src/lib/phrases";
import { FIELD_KEYS } from "../src/lib/types";
import { SAMPLES } from "../src/lib/samples";
import { CASES } from "./requests";

const TODAY = new Date(2027, 0, 1);
const read = (t: string) => readRequest(t, TODAY);

describe("sample requests", () => {
  let wrong = 0, right = 0, falseConfirmed = 0;
  for (const c of CASES)
    it(c.name, () => {
      const project = read(c.text);
      const got: Record<string, string> = {}, want: Record<string, string> = {};
      for (const key of FIELD_KEYS) {
        const e = c.expect[key];
        want[key] = typeof e === "object" ? e.status : (e ?? "missing");
        got[key] = assess(project.fields[key]).status;
        if (got[key] === want[key]) right++; else wrong++;
        if (got[key] === "confirmed" && want[key] !== "confirmed") falseConfirmed++;
      }
      expect(got).toEqual(want);
      for (const key of FIELD_KEYS) {
        const e = c.expect[key];
        if (typeof e === "object") expect(project.fields[key].evidence.map((x) => x.quote).join(" | ")).toContain(e.says);
      }
    });
  it("has no false confirmations", () => {
    console.log(`${CASES.length} requests: ${right}/${right + wrong} statuses match, ${falseConfirmed} false confirmations`);
    expect(falseConfirmed).toBe(0);
  });
});

describe("the core rule", () => {
  it("copies every quote exactly from the client's message", () => {
    for (const c of CASES) {
      const p = read(c.text);
      for (const key of FIELD_KEYS) for (const e of p.fields[key].evidence) {
        expect(e.quote).toBe(c.text.slice(e.start, e.end));
        expect(e.quote.length).toBeGreaterThan(0);
      }
    }
  });
  it("says To be confirmed for everything that is not clear", () => {
    const p = read("Build a modern website quickly.");
    expect(briefText(p)).toContain("Budget\nTo be confirmed");
    expect(briefText(p)).toContain('To be confirmed. The client said "quickly"');
    expect(checklistText(p)).toContain('[ ] "website"');
    expect(questions(p).map((q) => q.key)[0]).toBe("deadline");
  });
  it("writes a complete question for every open decision in every sample", () => {
    for (const c of CASES) for (const q of questions(read(c.text))) {
      expect(q.text).not.toMatch(/mentioned \.|""|undefined/);
      expect(q.text).toMatch(/\?$/);
    }
    const empty = questions(read("Hello there.")).map((q) => q.text);
    expect(empty).toHaveLength(9);
    expect(empty).toContain("Who will provide the text and the images?");
  });
  it("marks user details as added by us", () => {
    const p = updateField(read("I need a logo."), "budget", { userValue: "$400" });
    expect(briefText(p)).toContain("$400 (added by us, not stated by the client)");
    expect(questions(p).some((q) => q.key === "budget")).toBe(false);
  });
  it("gives phrases positions that match the original, including emoji and curly quotes", () => {
    const text = "Hi 👋 I’d like a website…\n• We’ll send photos & text\n2) Budget: Rs. 20,000. Deadline is March 15. Thanks!";
    for (const p of splitPhrases(text)) expect(text.slice(p.start, p.end)).toBe(p.text);
    const project = read(text);
    expect(assess(project.fields.budget).status).toBe("confirmed");
    expect(assess(project.fields.deadline).status).toBe("confirmed");
  });
});

describe("conflict check", () => {
  it("shows both quotes, puts the question first and picks no side", () => {
    const p = read("I need a one-page site. It should have home, menu and contact pages.");
    const q = questions(p)[0];
    expect(q.conflict).toBe(true);
    expect(q.text).toContain('"one-page site"');
    expect(q.text).toContain('"home, menu and contact pages"');
    expect(briefText(p)).toMatch(/Pages\nTo be confirmed\. The client said both/);
  });
  it("does not flag matching details", () => {
    for (const t of ["A 3 page website with home, menu and contact pages.", "We need a logo by 3 May. Deadline is May 3rd.", "I need a one-page site with home, menu and contact sections.", "Budget is $500. We can spend 500 dollars."])
      expect(FIELD_KEYS.map((k) => assess(read(t).fields[k]).conflict).filter(Boolean)).toEqual([]);
  });
});

describe("client reply loop", () => {
  const start = read("Build a modern website quickly.");
  const asked = questions(start).map((q) => q.key);
  const n = (k: string) => asked.indexOf(k as never) + 1;
  it("matches numbered answers and quotes the reply", () => {
    const reply = `${n("deadline")}. 15 March\n${n("budget")}) 20k\n${n("pages")}. Home, Our cakes, Contact\n${n("content")}. We will\n${n("style")}. not sure yet`;
    const { project, changed } = applyReply(start, reply, asked, TODAY);
    const status = (k: (typeof FIELD_KEYS)[number]) => assess(project.fields[k]).status;
    expect(["deadline", "budget", "pages", "content"].map((k) => status(k as never))).toEqual(Array(4).fill("confirmed"));
    expect(status("style")).toBe("unclear");
    expect(changed).toContain("style");
    expect(project.fields.pages.evidence[0].quote).toBe("Home, Our cakes, Contact");
    expect(project.fields.deadline.evidence.every((e) => e.source === 1)).toBe(true);
    expect(project.sources[0]).toBe("Build a modern website quickly.");
    expect(project.fields.deadline.replaced?.map((e) => e.quote)).toEqual(["quickly"]);
  });
  it("keeps vague replies Unclear", () => {
    for (const r of ["as soon as you can", "whenever works", "yes", "sometime in March", "up to you"])
      expect(assess(applyReply(start, `${n("deadline")}. ${r}`, asked, TODAY).project.fields.deadline).status).toBe("unclear");
    for (const r of ["yes", "not too much", "what do you suggest?", "depends"])
      expect(assess(applyReply(start, `${n("budget")}. ${r}`, asked, TODAY).project.fields.budget).status).not.toBe("confirmed");
  });
  it("does not confirm an answer typed under the wrong number", () => {
    const p = read("Hello, please help.");
    const q = questions(p).map((x) => x.key);
    for (const key of ["deliverable", "pages", "features", "content", "limits", "style"] as const)
      for (const answer of ["20 March", "$500"])
        expect(assess(applyReply(p, `${q.indexOf(key) + 1}. ${answer}`, q, TODAY).project.fields[key]).status).toBe("unclear");
  });
  it("reads an unnumbered reply", () => {
    const { project } = applyReply(start, "Hi, 20 March works for us. Our budget is $800.", asked, TODAY);
    expect(assess(project.fields.deadline).status).toBe("confirmed");
    expect(assess(project.fields.budget).status).toBe("confirmed");
  });
  it("flags a reply that disagrees with a settled detail", () => {
    const p = read("I need a logo by 3 May.");
    const { project } = applyReply(p, "The deadline is 1 May.", [], TODAY);
    expect(assess(project.fields.deadline).conflict).toBeTruthy();
  });
  it("lets a reply settle a conflict, and leaves user edits alone", () => {
    const p = updateField(read("We need a logo. Our budget is $300. The most we can spend is $200."), "deadline", { userValue: "1 June" });
    const q = questions(p).map((x) => x.key);
    const { project, kept } = applyReply(p, `${q.indexOf("budget") + 1}. $200\nDeadline: 5 June`, q, TODAY);
    expect(assess(project.fields.budget)).toMatchObject({ status: "confirmed" });
    expect(project.fields.deadline.userValue).toBe("1 June");
    expect(kept).toContain("deadline");
  });
});

describe("merging the AI's sorting", () => {
  const text = "I need a website with a contact form. Folks ought to pick a time slot. Budget is $500. We need it soon.";
  const p = read(text);
  const list = allPhrases(p); // 1 website, 2 time slot, 3 budget, 4 soon
  const merge = (picks: Parameters<typeof mergeSorting>[1]) => mergeSorting(p, picks, list, 1, TODAY);
  it("keeps what both found, and adds what only the AI found as a suggestion", () => {
    const m = merge({ deliverable: [1], features: [1, 2], budget: [3], deadline: [4] });
    expect(m.fields.deliverable).toEqual(p.fields.deliverable);
    expect(m.fields.budget).toEqual(p.fields.budget);
    expect(m.fields.features.evidence.map((e) => [e.quote, needsCheck(e)])).toEqual([["contact form", false], ["Folks ought to pick a time slot", true]]);
    expect(briefText(m)).not.toContain("time slot");
    expect(m.sorted).toBe(1);
  });
  it("never lets the AI turn vague wording into a fact", () => {
    const m = merge({ deadline: [4, 2] });
    expect(assess(m.fields.deadline).status).toBe("unclear");
    const yes = m.fields.deadline.evidence.map((e) => ({ ...e, accepted: true }));
    expect(assess({ key: "deadline", evidence: yes }).status).toBe("unclear");
  });
  it("asks a person when the AI puts a quote in another section", () => {
    const m = merge({ deliverable: [1], limits: [3] });
    expect(m.fields.budget.evidence[0].disputed).toBe(true);
    expect(briefText(m)).not.toContain("$500");
    expect(assess({ ...m.fields.budget, evidence: [{ ...m.fields.budget.evidence[0], accepted: true }] }).status).toBe("confirmed");
  });
  it("leaves details alone when the AI says nothing about them, and never touches user edits", () => {
    expect(merge({}).fields).toEqual(p.fields);
    const own = updateField(p, "features", { userValue: "Mine" });
    expect(mergeSorting(own, { features: [2] }, list, 1, TODAY).fields.features).toEqual(own.fields.features);
  });
  it("copies every AI suggestion exactly from the message", () => {
    const all = Object.fromEntries(FIELD_KEYS.map((k) => [k, [1, 2, 3, 4]]));
    for (const k of FIELD_KEYS) for (const e of merge(all).fields[k].evidence) expect(e.quote).toBe(text.slice(e.start, e.end));
  });
});

describe("samples on the start page", () => {
  it("read as intended", () => {
    const [bakery, , clear] = SAMPLES.map((s) => read(s.text));
    expect(assess(bakery.fields.deliverable).status).toBe("confirmed");
    expect(assess(bakery.fields.pages).conflict).toBeTruthy();
    expect(questions(clear).map((q) => q.key)).toEqual(["pages", "style"]);
  });
});

describe("tracing and AI", () => {
  it("shows unused phrases, and lets a user link one", () => {
    const p = read("I need a website. My cousin does the pictures.");
    const unused = allPhrases(p).filter((x) => !fieldsUsing(p, x).length);
    expect(unused.map((x) => x.text)).toEqual(["My cousin does the pictures."]);
    const linked = linkPhrase(p, "limits", unused[0], "user", TODAY);
    expect(linked.fields.limits.evidence[0].quote).toBe("My cousin does the pictures");
  });
  it("keeps AI picks Unclear until a person accepts them", () => {
    const p = read("I need a website. Payment of taxes is handled by Ravi.");
    const linked = linkPhrase(p, "limits", allPhrases(p)[1], "ai", TODAY);
    const e = linked.fields.limits.evidence[0];
    expect(evidenceStatus(e)).toBe("unclear");
    expect(evidenceStatus({ ...e, accepted: true })).toBe("confirmed");
  });
  it("lets the AI add to a list without changing what is settled, or reaching the brief unchecked", () => {
    const p = read("I need a website with a contact form. Something for loyal regulars to collect stamps.");
    const linked = linkPhrase(p, "features", allPhrases(p)[1], "ai", TODAY);
    expect(linked.fields.features.evidence).toHaveLength(2);
    expect(assess(linked.fields.features).status).toBe("confirmed");
    expect(briefText(linked)).not.toContain("stamps");
    expect(checklistText(linked)).not.toContain("stamps");
    const accepted = updateField(linked, "features", { evidence: linked.fields.features.evidence.map((e) => ({ ...e, accepted: true })) });
    expect(briefText(accepted)).toContain("stamps");
  });
  it("rejects anything from the AI except real phrase numbers", () => {
    expect(parsePicks('<think>x</think>{"budget": [], "done": [2, 3]}', ["budget", "done"], 3)).toEqual({ budget: [], done: [2, 3] });
    for (const bad of ['{"budget": [4]}', '{"budget": ["500 dollars"]}', '{"budget": "500"}', '{"budget": [1], "note": "hi"}', "{}", "sure!"])
      expect(() => parsePicks(bad, ["budget"], 3)).toThrow();
  });
});
