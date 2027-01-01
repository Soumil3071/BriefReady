import { aiRequest, answerSchema, buildMessages, parsePicks } from "@/lib/ai-prompt";

/**
 * The optional AI step: Qwen on Cloudflare Workers AI. The key stays here on the server.
 * We never store or log messages, and the reply is checked before anything reaches the page.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60; // Seconds allowed when hosted on Vercel.
const fail = (status: number, error: string) => Response.json({ error }, { status });
const keys = () => ({ account: process.env.CLOUDFLARE_ACCOUNT_ID?.trim(), token: process.env.CLOUDFLARE_API_TOKEN?.trim() });

// A small limit per visitor. It resets when the server restarts, which is enough for a demo.
const recent = new Map<string, number[]>();
function tooMany(ip: string) {
  const now = Date.now();
  if (recent.size > 5000) recent.clear();
  const times = (recent.get(ip) ?? []).filter((t) => now - t < 60_000);
  recent.set(ip, [...times, now]);
  return times.length >= 10;
}

export function GET() {
  const { account, token } = keys();
  return Response.json({ available: Boolean(account && token) });
}

export async function POST(request: Request) {
  const { account, token } = keys();
  if (!account || !token) return fail(503, "The AI is not set up");
  const origin = request.headers.get("origin");
  if (!origin || !URL.canParse(origin) || new URL(origin).host !== request.headers.get("host")) return fail(403, "Not allowed");
  if (tooMany(request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local")) return fail(429, "Too many tries. Wait a minute and try again");

  const raw = await request.text();
  if (raw.length > 60_000) return fail(413, "The message is too long");
  let input;
  try { input = aiRequest.parse(JSON.parse(raw)); } catch { return fail(400, "The request was not valid"); }

  const { phrases, fields } = input;
  try {
    const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/ai/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(50_000),
      body: JSON.stringify({
        model: process.env.AI_MODEL || "@cf/qwen/qwen3.8-27b",
        messages: buildMessages(phrases, fields),
        temperature: 0,
        // Thinking took 14 to 33 seconds in our tests, and 2 to 3 without it, for nearly the same answers.
        chat_template_kwargs: { enable_thinking: false },
        max_completion_tokens: 1000,
        response_format: { type: "json_schema", json_schema: { name: "picks", strict: true, schema: answerSchema(fields) } },
      }),
    });
    if (!response.ok) {
      console.error("Cloudflare status", response.status);
      if (response.status === 429) return fail(429, "The free AI limit is used up for now");
      return fail(502, [401, 403].includes(response.status) ? "The AI key was not accepted" : "The AI did not answer");
    }
    const data = await response.json();
    return Response.json({ picks: parsePicks(data.choices?.[0]?.message?.content ?? "", fields, phrases.length) });
  } catch {
    return fail(502, "The AI’s answer could not be used");
  }
}
