"use client";
import { RotateCcw, Undo2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import type { Picks } from "@/lib/ai-prompt";
import { allPhrases, applyReply, fieldsUsing, linkPhrase, mergeSorting, needsCheck, readRequest, updateField } from "@/lib/engine";
import { TINT } from "@/lib/colours";
import { briefText, checklistText, FIELD_NAMES, questions, questionsText } from "@/lib/outputs";
import { isLeadIn, overlaps } from "@/lib/phrases";
import { FIELD_KEYS, type Evidence, type Field, type FieldKey, type Phrase, type Project } from "@/lib/types";
import AiPanel from "./AiPanel";
import FieldCard from "./FieldCard";
import Message from "./Message";
import Output, { type Edit } from "./Output";
import Reply from "./Reply";
import Start from "./Start";

const TABS = ["decisions", "brief", "checklist", "questions"] as const;
type Tab = (typeof TABS)[number];
type Selection = { field: FieldKey; quote?: Evidence } | { phrase: string } | null;
interface Saved { project: Project; edits: Partial<Record<Tab, Edit>> }

// Change this number when the rules change, so old results are not shown as new ones.
const STORE = "briefready:v3";
const savedShape = z.object({
  project: z.object({ sources: z.array(z.string()).min(1), fields: z.record(z.enum(FIELD_KEYS), z.object({ key: z.enum(FIELD_KEYS), evidence: z.array(z.object({ source: z.number(), start: z.number(), end: z.number(), quote: z.string() }).loose()) }).loose()) }).loose(),
  edits: z.record(z.string(), z.object({ text: z.string(), base: z.string() })),
});

export default function App() {
  const [saved, setSaved] = useState<Saved | null>(null);
  const [past, setPast] = useState<Saved[]>([]);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>("decisions");
  const [selection, setSelection] = useState<Selection>(null);
  const [notice, setNotice] = useState("");
  const [autoAi, setAutoAi] = useState(false);
  const jump = useRef<string | null>(null);
  const latest = useRef<Saved | null>(null);
  latest.current = saved;

  useEffect(() => {
    try {
      for (const old of ["briefready:v1", "briefready:v2"]) localStorage.removeItem(old);
      const raw = localStorage.getItem(STORE);
      const parsed = raw && savedShape.safeParse(JSON.parse(raw));
      if (parsed && parsed.success) setSaved(parsed.data as unknown as Saved);
    } catch { /* A blocked or damaged store just means a fresh start. */ }
    setReady(true);
  }, []);
  useEffect(() => {
    if (!ready) return;
    try { if (saved) localStorage.setItem(STORE, JSON.stringify(saved)); else localStorage.removeItem(STORE); } catch { /* The page still works without saving. */ }
  }, [saved, ready]);
  useEffect(() => {
    if (!jump.current) return;
    document.getElementById(jump.current)?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    jump.current = null;
  }, [selection, tab]);

  const project = saved?.project;
  const phrases = useMemo(() => (project ? allPhrases(project) : []), [project]);
  const open = useMemo(() => (project ? questions(project) : []), [project]);

  const change = (next: Project) => { if (!saved) return; setPast([...past.slice(-30), saved]); setSaved({ ...saved, project: next }); };
  const undo = () => { const last = past.at(-1); if (last) { setSaved(last); setPast(past.slice(0, -1)); setNotice(""); } };
  const reset = () => {
    if (!confirm("Start over? This deletes the message and the brief from this browser.")) return;
    setSaved(null); setPast([]); setSelection(null); setNotice(""); setTab("decisions");
  };

  const header = (
    <header className="flex h-16 items-center justify-between border-b border-line bg-card px-5 sm:px-8">
      <span className="text-[18px] font-semibold">BriefReady</span>
      {project && <div className="flex gap-2">
        <button className="btn" disabled={!past.length} onClick={undo}><Undo2 size={16} strokeWidth={1.75} aria-hidden />Undo</button>
        <button className="btn" onClick={reset}><RotateCcw size={16} strokeWidth={1.75} aria-hidden />Start over</button>
      </div>}
    </header>
  );
  if (!ready) return header;
  if (!saved || !project) return <>{header}<Start onRead={(text, useAi) => { setAutoAi(useAi); setSaved({ project: readRequest(text), edits: {} }); setPast([]); window.scrollTo(0, 0); }} /></>;

  const chosen = selection && "phrase" in selection ? phrases.find((p) => p.id === selection.phrase) : undefined;
  const activeFields: FieldKey[] = selection ? ("field" in selection ? [selection.field] : chosen ? fieldsUsing(project, chosen) : []) : [];
  const activePhrases = new Set(selection ? ("field" in selection ? phrases.filter((p) => (selection.quote ? overlaps(p, selection.quote) : fieldsUsing(project, p).includes(selection.field))).map((p) => p.id) : [selection.phrase]) : []);

  const traceField = (key: FieldKey, quote?: Evidence) => {
    const first = phrases.find((p) => (quote ? overlaps(p, quote) : fieldsUsing(project, p).includes(key)));
    jump.current = first ? `phrase-${first.id}` : null;
    setSelection({ field: key, quote });
  };
  const tracePhrase = (p: Phrase) => {
    if (selection && "phrase" in selection && selection.phrase === p.id) return setSelection(null);
    const [key] = fieldsUsing(project, p);
    if (key) { setTab("decisions"); jump.current = `card-${key}`; }
    setSelection({ phrase: p.id });
  };
  const takePicks = (picks: Picks, list: Phrase[]) => {
    // Use the newest version, because the user may have kept working while the AI was busy.
    const now = latest.current;
    if (!now) return;
    setPast((p) => [...p.slice(-30), now]);
    setSaved({ ...now, project: mergeSorting(now.project, picks, list, Math.max(...list.map((p) => p.source)) + 1) });
  };
  const reply = (text: string) => {
    // The same numbers would now point at different questions, so a repeat is never applied.
    if (project.sources.slice(1).some((old) => old.trim() === text.trim())) return setNotice("You have already added this reply, so nothing changed.");
    const result = applyReply(project, text, asked);
    change(result.project);
    setSelection(null);
    const names = (keys: FieldKey[]) => keys.map((k) => FIELD_NAMES[k].toLowerCase()).join(", ");
    setNotice([result.changed.length ? `Updated: ${names(result.changed)}.` : "No open decision matched this reply. You can still use its phrases from the message panel.",
      result.kept.length ? `Kept your own detail for: ${names(result.kept)}.` : ""].join(" ").trim());
  };

  const asked = project.asked ?? open.map((q) => q.key);
  const unsorted = phrases.filter((p) => p.source >= (project.sorted ?? 0) && !p.smallTalk && !isLeadIn(p));
  const toCheck = FIELD_KEYS.flatMap((k) => (project.fields[k].userValue === undefined ? project.fields[k].evidence.filter(needsCheck) : [])).length;
  const conflicts = open.filter((q) => q.conflict).length;
  const text = { brief: briefText(project), checklist: checklistText(project), questions: questionsText(open) };
  const setEdit = (t: Tab) => (edit?: Edit) => setSaved({ ...saved, edits: { ...saved.edits, [t]: edit } as Saved["edits"] });
  const settled = FIELD_KEYS.length - open.length;
  const nothingFound = FIELD_KEYS.every((k) => !project.fields[k].evidence.length && project.fields[k].userValue === undefined);

  return (
    <>
      {header}
      <main className="mx-auto grid max-w-[1440px] items-start gap-6 p-5 sm:p-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section aria-label="Client messages" className="panel lg:sticky lg:top-8 lg:flex lg:max-h-[calc(100dvh-64px)] lg:flex-col">
          <div className="p-6 lg:overflow-y-auto">
            {project.sources.map((_, i) => (
              <div key={i} className={i ? "mt-6 border-t border-line pt-6" : ""}>
                <h2 className="mb-3 text-[14px] leading-5 font-medium text-soft">{i ? `Client reply ${i}` : "The client’s message"}</h2>
                <Message project={project} source={i} activeIds={activePhrases} tint={activeFields[0] && TINT[activeFields[0]]} onSelect={tracePhrase} />
              </div>
            ))}
          </div>
          {chosen ? (
            <div className="border-t border-line px-6 py-4">
              <label htmlFor="link" className="block text-[14px] leading-5 text-soft">{activeFields.length ? `Used for ${activeFields.map((k) => FIELD_NAMES[k].toLowerCase()).join(", ")}. Use it for something else too?` : "This phrase is not used. Does it answer a decision?"}</label>
              <select id="link" value="" className="field mt-2 h-9 py-0" onChange={(e) => {
                const key = e.target.value as FieldKey;
                change(linkPhrase(project, key, chosen, "user"));
                setTab("decisions"); jump.current = `card-${key}`; setSelection({ field: key });
              }}>
                <option value="" disabled>Choose a decision</option>
                {FIELD_KEYS.filter((k) => !activeFields.includes(k)).map((k) => <option key={k} value={k}>{FIELD_NAMES[k]}</option>)}
              </select>
            </div>
          ) : (
            <p className="border-t border-line px-6 py-4 text-[14px] leading-6 text-soft">
              <span className="mark mark-confirmed">Clear</span>, <span className="mark mark-unclear">vague</span> and <span className="mark mark-conflict">conflicting</span> words are underlined. Select a phrase to see where it is used.
            </p>
          )}
        </section>

        <section aria-label="Results" className="min-w-0">
          <h1 className="text-[28px] leading-[34px] font-medium">{open.length ? `${settled} of ${FIELD_KEYS.length} decisions are settled` : "Every decision is settled"}</h1>
          <p className="mt-1 mb-5 text-soft">{open.length ? `${open.length} to ask the client about${conflicts ? `, including ${conflicts === 1 ? "a conflict" : `${conflicts} conflicts`}` : ""}` : "Read the brief once more before you send it"}</p>
          {nothingFound && <p role="status" className="mb-5 rounded-lg border border-line bg-card px-4 py-3 text-[14px] leading-5"><span className="font-medium">We found no project details in this message.</span> <span className="text-soft">The rules read English only. Check the text, use “Sort with AI” if it is shown, or select a phrase on the left and choose what it answers.</span></p>}
          <div className="panel overflow-hidden">
            <div role="tablist" aria-label="Results" className="flex overflow-x-auto border-b border-line px-2 sm:gap-1 sm:px-3 pt-2"
              onKeyDown={(e) => {
                const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
                if (!step) return;
                const next = TABS[(TABS.indexOf(tab) + step + TABS.length) % TABS.length];
                setTab(next); document.getElementById(`tab-${next}`)?.focus();
              }}>
              {TABS.map((t) => (
                <button key={t} id={`tab-${t}`} role="tab" aria-selected={tab === t} aria-controls="results" tabIndex={tab === t ? 0 : -1} onClick={() => setTab(t)}
                  className={`h-10 border-b-2 px-2 sm:px-3 font-medium whitespace-nowrap capitalize transition-colors duration-150 -outline-offset-2 ${tab === t ? "border-ink text-text" : "border-transparent text-muted hover:text-text"}`}>
                  {t}{t === "questions" && open.length > 0 && <span className="ml-1.5 font-normal tabular-nums">{open.length}</span>}
                </button>
              ))}
            </div>
            <div id="results" role="tabpanel" aria-labelledby={`tab-${tab}`}>
              <div hidden={tab !== "decisions"}>
                {(unsorted.length > 0 || project.sorted) && <AiPanel phrases={unsorted} auto={autoAi && !project.sorted} toCheck={toCheck} onPicks={takePicks} />}
                {FIELD_KEYS.map((key) => (
                  <FieldCard key={key} field={project.fields[key]} active={activeFields.includes(key)}
                    traced={selection && "field" in selection && selection.field === key ? selection.quote : undefined} onTrace={(e) => traceField(key, e)}
                    onChange={(patch: Partial<Field>) => change(updateField(project, key, patch))} />
                ))}
              </div>
              {tab === "brief" && <Output key="brief" name="brief" text={text.brief} edit={saved.edits.brief} onEdit={setEdit("brief")} />}
              {tab === "checklist" && <Output key="checklist" name="checklist" text={text.checklist} edit={saved.edits.checklist} onEdit={setEdit("checklist")} />}
              {tab === "questions" && <>
                <Output key="questions" name="questions" text={text.questions} edit={saved.edits.questions} onEdit={setEdit("questions")}
                  onCopied={() => setSaved({ ...saved, project: { ...project, asked: open.map((q) => q.key) } })} />
                <Reply asked={asked} notice={notice} onApply={reply} />
              </>}
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
