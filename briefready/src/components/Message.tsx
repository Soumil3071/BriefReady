"use client";
import { Fragment } from "react";
import { assess, evidenceStatus, fieldsUsing, wasReplaced } from "@/lib/engine";
import { isLeadIn, splitPhrases } from "@/lib/phrases";
import { FIELD_KEYS, type Phrase, type Project } from "@/lib/types";

/** The original text, exactly as pasted, with each phrase selectable and each quote underlined. */
export default function Message({ project, source, activeIds, tint, onSelect }: {
  project: Project; source: number; activeIds: Set<string>; tint?: string; onSelect: (p: Phrase) => void;
}) {
  const text = project.sources[source];
  const marks = FIELD_KEYS.flatMap((key) => {
    const conflict = assess(project.fields[key]).conflict;
    return project.fields[key].evidence.filter((e) => e.source === source)
      .map((e) => ({ start: e.start, end: e.end, kind: conflict?.includes(e) ? "conflict" : evidenceStatus(e) }));
  });
  const styled = (from: number, to: number) => {
    const points = [...new Set([from, to, ...marks.flatMap((m) => [m.start, m.end]).filter((x) => x > from && x < to)])].sort((a, b) => a - b);
    return points.slice(0, -1).map((start, i) => {
      const inside = marks.filter((m) => m.start <= start && points[i + 1] <= m.end).sort((a, b) => (a.end - a.start) - (b.end - b.start));
      const kind = inside.find((m) => m.kind === "conflict")?.kind ?? inside[0]?.kind;
      const part = text.slice(start, points[i + 1]);
      return kind ? <span key={start} className={`mark mark-${kind}`}>{part}</span> : <Fragment key={start}>{part}</Fragment>;
    });
  };

  const phrases = splitPhrases(text, source);
  return (
    <div className="font-client text-[19px] leading-[32px] break-words whitespace-pre-wrap">
      {phrases.map((p, i) => {
        const unused = !p.smallTalk && !isLeadIn(p) && !fieldsUsing(project, p).length;
        return (
          <Fragment key={p.id}>
            {text.slice(i ? phrases[i - 1].end : 0, p.start)}
            <span id={`phrase-${p.id}`} role="button" tabIndex={0} aria-pressed={activeIds.has(p.id)}
              style={activeIds.has(p.id) && tint ? { backgroundColor: tint } : undefined}
              className={`phrase ${activeIds.has(p.id) ? "phrase-on" : ""}`}
              onClick={() => onSelect(p)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(p); } }}>
              {styled(p.start, p.end)}
              {unused && <span className="ml-1.5 rounded bg-raised px-1.5 py-0.5 align-middle font-sans text-[12px] leading-4 text-muted">{wasReplaced(project, p) ? "Answered in reply" : "Not used"}</span>}
            </span>
          </Fragment>
        );
      })}
      {text.slice(phrases.at(-1)?.end ?? 0)}
    </div>
  );
}
