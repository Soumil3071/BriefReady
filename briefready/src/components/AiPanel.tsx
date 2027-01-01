"use client";
import { useEffect, useRef, useState } from "react";
import type { Picks } from "@/lib/ai-prompt";
import { FIELD_KEYS, type Phrase } from "@/lib/types";

type State = { at: "idle" } | { at: "reading" } | { at: "done" | "failed"; text: string };

/**
 * The AI step. Qwen sorts numbered phrases into sections, and the rules' results stay on
 * screen while it works. If it fails, those results are the answer.
 */
export default function AiPanel({ phrases, auto, toCheck, onPicks }: {
  phrases: Phrase[]; auto: boolean; toCheck: number; onPicks: (picks: Picks, phrases: Phrase[]) => void;
}) {
  const [state, setState] = useState<State>({ at: auto ? "reading" : "idle" });
  const [available, setAvailable] = useState(auto);
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<AbortController | null>(null);

  const send = async () => {
    dialog.current?.close();
    setState({ at: "reading" });
    const control = (request.current = new AbortController());
    try {
      const r = await fetch("/api/ai", {
        method: "POST", signal: control.signal, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phrases: phrases.map((p) => p.text), fields: FIELD_KEYS, consent: true }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error);
      onPicks(data.picks, phrases);
      setState({ at: "done", text: "" });
    } catch (e) {
      if (control.signal.aborted) { if (request.current === control) setState({ at: "idle" }); return; }
      setState({ at: "failed", text: e instanceof Error && !(e instanceof TypeError) && !(e instanceof SyntaxError) && e.message ? e.message : "The AI could not be reached" });
    }
  };
  useEffect(() => {
    if (auto && phrases.length) void send();
    else fetch("/api/ai").then((r) => r.json()).then((d) => setAvailable(d.available === true)).catch(() => {});
    return () => { const open = request.current; request.current = null; open?.abort(); };
    // Runs once, when the message is first opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const waiting = phrases.length > 0;
  if (!waiting && !toCheck && state.at !== "done") return null;
  if (waiting && !available) return null;
  return (
    <section aria-label="AI sorting" className="border-b border-line bg-page/60 px-5 py-4">
      <p aria-live="polite" className="text-[14px] leading-5 text-soft">
        {!waiting ? (toCheck ? `The AI has sorted the message. ${toCheck} ${toCheck === 1 ? "line needs" : "lines need"} your check, and nothing enters the brief until you say yes.` : "The AI has sorted the message, and there is nothing left to check.")
          : state.at === "reading" ? "The AI is sorting the message. These are the first results from our rules, and you can already use them."
          : state.at === "failed" ? <><span className="font-medium text-text">{state.text}.</span> You still have the results from our rules below.</>
          : "These results come from our rules. An AI can read the text and sort it too."}
      </p>
      {state.at === "reading" && waiting && <progress className="mt-3 block h-1.5 w-full accent-ink" aria-label="The AI is sorting the message" />}
      {waiting && <div className="mt-3 flex flex-wrap gap-2">
        {state.at === "reading"
          ? <button className="btn" onClick={() => request.current?.abort()}>Stop</button>
          : <button className="btn" onClick={() => dialog.current?.showModal()}>{state.at === "failed" ? "Try again" : "Sort with AI"}</button>}
      </div>}
      <dialog ref={dialog} aria-labelledby="ai-title" className="m-auto w-[min(520px,calc(100vw-32px))] rounded-xl p-6 text-text backdrop:bg-black/40">
        <h2 id="ai-title" className="text-[20px] leading-7 font-medium">Send this text to the AI?</h2>
        <p className="mt-2 text-soft">It will leave this browser and go through our server to an AI model at Cloudflare. We do not store it. Cloudflare says it does not keep it after answering or use it to train AI.</p>
        <ul className="font-client mt-4 max-h-48 list-disc space-y-1 overflow-y-auto rounded-lg bg-raised py-3 pr-4 pl-8 text-[16px] leading-6">
          {phrases.map((p) => <li key={p.id} className="break-words">{p.text}</li>)}
        </ul>
        <p className="mt-4 text-soft">Cancel if you see a phone number, address or other private detail.</p>
        <div className="mt-6 flex justify-end gap-2"><button className="btn" autoFocus onClick={() => dialog.current?.close()}>Cancel</button><button className="btn btn-main" onClick={send}>Send</button></div>
      </dialog>
    </section>
  );
}
