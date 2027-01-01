"use client";
import { Check, CircleHelp, CircleDashed, Pencil } from "lucide-react";
import { useState } from "react";
import { assess, evidenceStatus, needsCheck } from "@/lib/engine";
import { TINT } from "@/lib/colours";
import { FIELD_NAMES } from "@/lib/outputs";
import type { Evidence, Field } from "@/lib/types";

const STATUS = {
  confirmed: { label: "Confirmed", tone: "text-ok", Icon: Check },
  unclear: { label: "Unclear", tone: "text-unclear", Icon: CircleHelp },
  missing: { label: "Missing", tone: "text-missing", Icon: CircleDashed },
  user: { label: "Added by you", tone: "text-ink", Icon: Pencil },
};

export default function FieldCard({ field, active, traced, onTrace, onChange }: {
  field: Field; active: boolean; traced?: Evidence; onTrace: (e?: Evidence) => void; onChange: (patch: Partial<Field>) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const a = assess(field);
  const own = field.userValue !== undefined;
  const { label, tone, Icon } = STATUS[own ? "user" : a.status];
  const name = FIELD_NAMES[field.key];
  const remove = (e: Evidence) => onChange({ evidence: field.evidence.filter((x) => x !== e) });
  const save = () => { const v = draft?.trim(); onChange({ userValue: v || undefined }); setDraft(null); };

  return (
    <article id={`card-${field.key}`} aria-label={`${name}: ${label}`} tabIndex={-1}
      className={`grid gap-x-6 gap-y-2 border-b border-line px-5 py-4 transition-colors duration-150 last:border-0 sm:grid-cols-[152px_1fr] ${active ? "card-on" : ""}`}
      style={active ? { backgroundColor: `color-mix(in srgb, ${TINT[field.key]} 35%, white)` } : undefined}>
      <div>
        <h3 className="flex items-start gap-2 font-medium">
          <span aria-hidden className="mt-[5px] size-3 shrink-0 rounded-[3px] border border-black/15" style={{ backgroundColor: TINT[field.key] }} />
          {field.evidence.length ? <button className="text-left hover:underline" title="Show all of these lines in the message" onClick={() => onTrace()}>{name}</button> : name}
        </h3>
        <p className={`mt-1 flex items-center gap-1.5 text-[13px] leading-5 font-medium ${tone}`}><Icon size={16} strokeWidth={1.75} aria-hidden />{label}</p>
      </div>
      <div className="min-w-0 space-y-2">
        {own && <p className="break-words whitespace-pre-wrap">{field.userValue}</p>}
        {a.conflict && !own && <p className="text-[14px] leading-5 font-medium text-missing">Conflict: the client gave two different answers</p>}
        {field.evidence.map((e) => (
          <div key={`${e.source}-${e.start}-${e.end}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
            <button onClick={() => onTrace(e)} style={traced === e ? { backgroundColor: TINT[field.key] } : undefined} title="Show this in the message"
              className={`font-client mark mark-${a.conflict?.includes(e) ? "conflict" : evidenceStatus(e)} max-w-full rounded text-left text-[18px] leading-[28px] break-words hover:bg-raised ${own ? "text-muted" : ""}`}>
              “{e.quote}”
            </button>
            {e.source > 0 && <span className="text-[13px] leading-5 text-muted">from reply {e.source}</span>}
            {needsCheck(e) && <span className="text-[13px] leading-5 text-muted">{e.disputed ? "Rules and AI disagree" : "AI suggestion"}</span>}
            {needsCheck(e) && <button className="btn-text text-ink" onClick={() => onChange({ evidence: field.evidence.map((x) => (x === e ? { ...x, accepted: true } : x)) })}>Yes, this answers it</button>}
            <button className="btn-text" aria-label={`Remove “${e.quote}” from ${name}`} onClick={() => remove(e)}>{needsCheck(e) ? "No, remove it" : "Remove"}</button>
          </div>
        ))}
        {!own && field.evidence.filter(needsCheck).length > 1 && <button className="btn-text text-ink" onClick={() => onChange({ evidence: field.evidence.map((x) => (needsCheck(x) ? { ...x, accepted: true } : x)) })}>Yes to all {field.evidence.filter(needsCheck).length}</button>}
        {!own && a.status === "unclear" && a.reason && !a.conflict && <p className="text-[14px] leading-5 text-soft">{a.reason}</p>}
        {!own && a.status === "missing" && <p className="text-[14px] leading-5 text-soft">Not mentioned, so it becomes a question for the client</p>}

        {draft === null ? (
          <div className="flex gap-4">
            <button className="btn-text" onClick={() => setDraft(field.userValue ?? "")}>{own ? "Edit" : "Add your own detail"}</button>
            {!own && a.status === "missing" && field.key !== "deliverable" && <button className="btn-text" onClick={() => onChange({ userValue: "Not needed for this project" })}>Not needed</button>}
            {own && <button className="btn-text" onClick={() => onChange({ userValue: undefined })}>Remove my detail</button>}
          </div>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-2">
            <label className="block text-[13px] leading-5 text-soft" htmlFor={`own-${field.key}`}>Your detail. It will be marked as added by you, not as the client’s words.</label>
            <textarea id={`own-${field.key}`} autoFocus rows={2} maxLength={500} className="field" value={draft} onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Escape") setDraft(null); }} />
            <div className="flex gap-2"><button className="btn btn-main">Save</button><button type="button" className="btn" onClick={() => setDraft(null)}>Cancel</button></div>
          </form>
        )}
      </div>
    </article>
  );
}
