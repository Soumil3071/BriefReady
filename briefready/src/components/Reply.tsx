"use client";
import { useState } from "react";
import { FIELD_NAMES } from "@/lib/outputs";
import type { FieldKey } from "@/lib/types";

export default function Reply({ asked, notice, onApply }: { asked: FieldKey[]; notice: string; onApply: (text: string) => void }) {
  const [text, setText] = useState("");
  const over = text.length - 8000;
  return (
    <form className="border-t border-line p-5" onSubmit={(e) => { e.preventDefault(); if (text.trim() && over <= 0) { onApply(text); setText(""); } }}>
      <label htmlFor="reply" className="text-[17px] leading-6 font-medium">Did the client reply?</label>
      <p id="reply-help" className="mt-1 mb-3 text-[14px] leading-5 text-soft">
        Paste the answer here and the open decisions update. {asked.length > 0 && <>Numbered answers match this order: {asked.map((k, i) => `${i + 1} ${FIELD_NAMES[k].toLowerCase()}`).join(", ")}.</>}
      </p>
      <textarea id="reply" aria-describedby="reply-help" rows={5} aria-invalid={over > 0} className="field font-client resize-y text-[17px] leading-[26px]" value={text} onChange={(e) => setText(e.target.value)} placeholder="1. 20 March" />
      <div className="mt-3 flex flex-wrap items-center gap-4"><button className="btn btn-main" disabled={!text.trim() || over > 0}>Update the decisions</button></div>
      <p role="status" className="mt-3 text-[14px] leading-5 font-medium empty:hidden">{over > 0 ? `This reply is ${over.toLocaleString("en")} characters too long. Shorten it so nothing gets cut off.` : notice}</p>
    </form>
  );
}
