"use client";
import { useEffect, useRef, useState } from "react";
import type { Picks } from "@/lib/ai-prompt";
import type { FieldKey, Phrase } from "@/lib/types";

type State = { at: "idle" } | { at: "reading" } | { at: "done" | "failed"; text: string };

/** The optional AI step. It can only point to a phrase, and any failure leaves the results as they were. */
export default function AiPanel({ phrases, fields, onPicks }: { phrases: Phrase[]; fields: FieldKey[]; onPicks: (picks: Picks, phrases: Phrase[]) => void }) {
  const [state, setState] = useState<State>({ at: "idle" });
  const [available, setAvailable] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    fetch("/api/ai").then((r) => r.json()).then((d) => setAvailable(d.available === true)).catch(() => {});
    return () => request.current?.abort();
  }, []);

  const send = async () => {
    dialog.current?.close();
    setState({ at: "reading" });
    const control = (request.current = new AbortController());
    try {
      const r = await fetch("/api/ai", {
        method: "POST", signal: control.signal, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phrases: phrases.map((p) => p.text), fields, consent: true }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error);
      const n = Object.values(data.picks as Picks).flat().length;
      onPicks(data.picks, phrases);
      setState({ at: "done", text: n ? `The AI found ${n} possible ${n === 1 ? "answer" : "answers"}. Check each one in the list below.` : "The AI found no more answers in the message." });
    } catch (e) {
      if (control.signal.aborted) return setState({ at: "idle" });
      setState({ at: "failed", text: e instanceof Error && !(e instanceof TypeError) && e.message ? e.message : "The AI could not be reached" });
    }
  };

  if (!available || ((!fields.length || !phrases.length) && state.at !== "done")) return null;
  return (
    <section aria-label="Look again with AI" className="border-b border-line bg-page/60 px-5 py-4">
      <p aria-live="polite" className="text-[14px] leading-5 text-soft">
        {state.at === "idle" && `${phrases.length} ${phrases.length === 1 ? "phrase was" : "phrases were"} not used. An AI can read ${phrases.length === 1 ? "it" : "them"} and suggest where ${phrases.length === 1 ? "it belongs" : "they belong"}, for you to check.`}
        {state.at === "reading" && "The AI is reading the unused phrases. You can keep working."}
        {state.at === "done" && state.text}
        {state.at === "failed" && <><span className="font-medium text-text">{state.text}.</span> Your results below have not changed.</>}
      </p>
      <div className="mt-3 flex flex-wrap gap-2 empty:hidden">
        {(state.at === "idle" || state.at === "failed") && <button className="btn" onClick={() => dialog.current?.showModal()}>{state.at === "failed" ? "Try again" : "Improve with AI"}</button>}
        {state.at === "reading" && <button className="btn" onClick={() => request.current?.abort()}>Stop</button>}
      </div>
      <dialog ref={dialog} aria-labelledby="ai-title" className="m-auto w-[min(520px,calc(100vw-32px))] rounded-xl p-6 text-text backdrop:bg-black/40">
        <h2 id="ai-title" className="text-[20px] leading-7 font-medium">Send these phrases to the AI?</h2>
        <p className="mt-2 text-soft">They will leave this browser and go through our server to an AI model at Cloudflare. We do not store them. Cloudflare says it does not keep them after answering or use them to train AI.</p>
        <ul className="font-client mt-4 max-h-48 list-disc space-y-1 overflow-y-auto rounded-lg bg-raised py-3 pr-4 pl-8 text-[16px] leading-6">
          {phrases.map((p) => <li key={p.id} className="break-words">{p.text}</li>)}
        </ul>
        <p className="mt-4 text-soft">Cancel if you see a phone number, address or other private detail.</p>
        <div className="mt-6 flex justify-end gap-2"><button className="btn" autoFocus onClick={() => dialog.current?.close()}>Cancel</button><button className="btn btn-main" onClick={send}>Send</button></div>
      </dialog>
    </section>
  );
}
