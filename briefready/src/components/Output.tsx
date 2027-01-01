"use client";
import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";

async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const box = document.createElement("textarea");
    box.value = text; document.body.append(box); box.select();
    const ok = document.execCommand("copy");
    box.remove();
    return ok;
  }
}

export interface Edit { text: string; base: string }

/** An editable result. If the cards change after a manual edit, the edit is kept and we say so. */
export default function Output({ name, text, edit, onEdit, onCopied }: {
  name: string; text: string; edit?: Edit; onEdit: (e?: Edit) => void; onCopied?: () => void;
}) {
  const [state, setState] = useState<"" | "copied" | "failed">("");
  const value = edit?.text ?? text;
  useEffect(() => { if (!state) return; const t = setTimeout(() => setState(""), 2500); return () => clearTimeout(t); }, [state]);
  return (
    <div className="p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <label htmlFor={`out-${name}`} className="text-[14px] leading-5 text-soft">You can edit this text before you copy it</label>
        <button className="btn btn-main" onClick={async () => { const ok = await copyText(value); setState(ok ? "copied" : "failed"); if (ok) onCopied?.(); }}>
          {state === "copied" ? <Check size={16} aria-hidden /> : <Copy size={16} strokeWidth={1.75} aria-hidden />}
          {state === "copied" ? "Copied" : `Copy ${name}`}
        </button>
      </div>
      <p role="status" className={state === "failed" ? "mb-3 text-[14px] text-missing" : "sr-only"}>{state === "copied" ? `The ${name} was copied` : state === "failed" ? "Copying was blocked. Select the text and copy it yourself." : ""}</p>
      {edit && (
        <p className="mb-3 flex flex-wrap items-center gap-x-3 rounded-lg bg-raised px-3 py-2 text-[14px] leading-5 text-soft">
          {edit.base !== text ? "The decisions changed after you edited this text." : "You edited this text."}
          <button className="btn-text text-ink" onClick={() => onEdit(undefined)}>Rebuild from the decisions</button>
        </p>
      )}
      <textarea id={`out-${name}`} className="field min-h-64 resize-y leading-6 [field-sizing:content]" rows={14} value={value} spellCheck={false}
        onChange={(e) => onEdit(e.target.value === text ? undefined : { text: e.target.value, base: edit?.base ?? text })} />
    </div>
  );
}
