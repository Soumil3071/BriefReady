"use client";
import { useEffect, useState } from "react";
import { aiAvailable, aiKnown } from "@/lib/ai-available";
import { readRequest } from "@/lib/engine";
import { SAMPLES } from "@/lib/samples";
import type { Project } from "@/lib/types";
import Message from "./Message";

export const MAX = 8000;
const DEMO = readRequest("Build a modern website quickly.");

export default function Start({ onRead }: { onRead: (text: string, useAi: boolean) => void }) {
  const [text, setText] = useState("");
  // null means we are still asking the server.
  const [ai, setAi] = useState<boolean | null>(aiKnown);
  const over = text.length - MAX;
  const ready = text.trim() !== "" && over <= 0 && ai !== null;
  useEffect(() => { let open = true; void aiAvailable().then((yes) => { if (open) setAi(yes); }); return () => { open = false; }; }, []);
  return (
    <main className="mx-auto grid max-w-[1120px] items-center gap-x-16 gap-y-12 px-5 py-12 lg:min-h-[calc(100dvh-64px)] lg:grid-cols-[1fr_400px]">
      <form onSubmit={(e) => { e.preventDefault(); if (ready) onRead(text, ai === true); }}>
        <h1 className="text-balance text-[40px] leading-[1.08] font-medium tracking-[-0.02em] sm:text-[48px]">See what your client left out</h1>
        <p className="mt-4 max-w-[52ch] text-[17px] leading-[26px] text-soft">Paste a project request. You get a draft brief, a checklist and the questions to ask, without a single guess.</p>
        <label htmlFor="request" className="mt-8 mb-2 block font-medium">The client’s message</label>
        <textarea id="request" required rows={8} aria-invalid={over > 0} aria-describedby="length" value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste a chat or an email here"
          className="field font-client resize-y p-4 text-[18px] leading-[28px]" />
        <p id="length" role="status" className="mt-2 text-[14px] leading-5 font-medium text-missing empty:hidden">{over > 0 ? `This message is ${over.toLocaleString("en")} characters too long. Shorten it to ${MAX.toLocaleString("en")} so nothing gets cut off.` : ""}</p>
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-3">
          <button className="btn btn-main h-11 px-5 text-[15px]" disabled={!ready}>{ai === false ? "Read the message" : "Read with AI"}</button>
          {ai !== false && <button type="button" className="btn h-11 px-4 text-[15px]" disabled={!ready} onClick={() => onRead(text, false)}>Read without AI</button>}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px] text-muted">Or try
            {SAMPLES.map((s) => <button type="button" key={s.name} className="btn-text text-[14px]" onClick={() => setText(s.text)}>{s.name.toLowerCase()}</button>)}
          </div>
        </div>
        <p className="mt-4 text-[13px] leading-5 text-muted">{ai !== false ? "With AI, the message goes through our server to a model at Cloudflare, which says it does not keep it. Remove phone numbers and other private details first. Without AI, it stays in this browser." : "The message stays in this browser."}</p>
        {ai !== false && <p className="mt-2 text-[13px] leading-5 text-muted">The AI is free but limited to about 60 to 300 messages a day, shared by everyone using this site. If it runs out, you still get results without AI.</p>}
      </form>
      <Example project={DEMO} />
    </main>
  );
}

function Example({ project }: { project: Project }) {
  const rows = [["“website”", "Confirmed", "text-ok", "The client said it"], ["“modern”", "Unclear", "text-unclear", "Ask for two or three sites they like"], ["“quickly”", "Unclear", "text-unclear", "Ask for an exact date"], ["Pages", "Missing", "text-missing", "Ask which pages they need"], ["Budget", "Missing", "text-missing", "Ask what they can spend"]];
  return (
    <section aria-label="Example" className="panel p-6">
      <p className="text-[13px] leading-5 text-muted">One line from a client</p>
      <div inert className="mt-2 [&>div]:text-[26px] [&>div]:leading-[40px]"><Message project={project} source={0} activeIds={new Set()} onSelect={() => {}} /></div>
      <ul className="mt-5 border-t border-line">
        {rows.map(([what, status, tone, why]) => (
          <li key={what} className="grid grid-cols-[92px_1fr] gap-x-4 border-b border-line py-3 last:border-0 last:pb-0">
            <span className={what.startsWith("“") ? "font-client text-[18px]" : "font-medium"}>{what}</span>
            <span><span className={`font-medium ${tone}`}>{status}</span><span className="block text-[14px] leading-5 text-soft">{why}</span></span>
          </li>
        ))}
      </ul>
    </section>
  );
}
