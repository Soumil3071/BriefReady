import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "../src/app/api/ai/route";

// Cloudflare is replaced by a stand-in here. This checks our side only, not the live service.
const cloud = vi.fn();
const says = (text: string) => cloud.mockResolvedValue(Response.json({ choices: [{ message: { content: text } }] }));
const body = { phrases: ["I need a logo.", "Ravi signs it off."], fields: ["done", "budget"], consent: true };
let visitor = 0;
const ask = (data: unknown, origin = "http://app.test") => POST(new Request("http://app.test/api/ai", {
  method: "POST", body: JSON.stringify(data), headers: { origin, host: "app.test", "x-forwarded-for": `visitor-${visitor}` },
}));

beforeEach(() => { visitor++; cloud.mockReset(); vi.stubGlobal("fetch", cloud); vi.stubEnv("CLOUDFLARE_API_TOKEN", "secret-key"); vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acc"); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("returns only phrase numbers", async () => {
  says('{"done": [2], "budget": []}');
  const response = await ask(body);
  expect(await response.json()).toEqual({ picks: { done: [2], budget: [] } });
  expect(cloud.mock.calls[0][0]).toBe("https://api.cloudflare.com/client/v4/accounts/acc/ai/v1/chat/completions");
  expect(cloud.mock.calls[0][1].body).toContain("2. Ravi signs it off.");
});
it("rejects made-up answers and hides the key", async () => {
  for (const bad of ['{"done": [9], "budget": []}', '{"done": ["when Ravi is happy"], "budget": []}', "secret-key", ""]) {
    says(bad); visitor++;
    const response = await ask(body);
    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain("secret-key");
  }
});
it("sends nothing without consent, from another site, or with bad input", async () => {
  expect((await ask({ ...body, consent: false })).status).toBe(400);
  expect((await ask(body, "http://other.test")).status).toBe(403);
  expect((await ask({ ...body, fields: ["password"] })).status).toBe(400);
  expect(cloud).not.toHaveBeenCalled();
});
it("limits repeated use and reports the free limit", async () => {
  cloud.mockImplementation(async () => new Response("", { status: 429 }));
  const codes = [];
  for (let i = 0; i < 11; i++) codes.push((await ask(body)).status);
  expect(codes).toEqual(Array(11).fill(429));
  expect(cloud).toHaveBeenCalledTimes(10);
});
it("is hidden without a key", async () => {
  vi.stubEnv("CLOUDFLARE_API_TOKEN", "");
  expect(await GET().json()).toEqual({ available: false });
  expect((await ask(body)).status).toBe(503);
});
