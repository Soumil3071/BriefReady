// Drives the built app in Edge. Run "npm run build", then "npm start", then "npm run check:browser".
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const url = process.env.APP_URL ?? "http://localhost:3000";
const shots = process.env.SHOTS;
const browser = await chromium.launch({ channel: "msedge" });
const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
await context.grantPermissions(["clipboard-read", "clipboard-write"]);
const page = await context.newPage();
page.setDefaultTimeout(8000);
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));
const shot = async (name, full = true) => { if (shots) { await page.waitForTimeout(250); await page.screenshot({ path: `${shots}/${name}.png`, fullPage: full }); } };
const step = async (name, run) => { await run(); console.log("ok", name); };
const tab = (name) => page.getByRole("tab", { name }).click();
const card = (name) => page.getByRole("article", { name });
const clip = () => page.evaluate(() => navigator.clipboard.readText());

// The AI is replaced by a stand-in here. Use "npm run check:ai" for the real one.
let ready = false, sent = 0, checks = 0, slow = 0, answer = null;
await page.route("**/api/ai", async (r) => {
  if (r.request().method() === "GET") {
    checks++;
    if (slow) { slow--; return r.abort(); }
    return r.fulfill({ json: { available: ready } });
  }
  sent++;
  const { phrases } = r.request().postDataJSON();
  await new Promise((done) => setTimeout(done, 700));
  await r.fulfill(answer(phrases)).catch(() => {});
});
const at = (phrases, word) => [phrases.findIndex((p) => p.includes(word)) + 1];
const write = (text) => page.getByLabel("The client’s message").fill(text);
const startOver = async () => { page.once("dialog", (d) => d.accept()); await page.getByRole("button", { name: "Start over" }).click(); await page.getByLabel("The client’s message").waitFor(); };

await page.goto(url);
await step("start page", async () => { await page.getByRole("button", { name: "Read the message" }).waitFor(); await shot("1-start"); });
await step("read a request", async () => {
  await page.getByRole("button", { name: "a bakery" }).click();
  await page.getByRole("button", { name: "Read the message" }).click();
  await card("Budget: Confirmed").waitFor();
  assert.equal(await page.getByRole("article").count(), 9);
  await shot("2-decisions");
});
await step("conflict check", async () => { await card("Pages: Unclear").getByText("Conflict: the client gave two different answers").waitFor(); });
await step("trace from card to phrase", async () => {
  await card("Budget").getByRole("button", { name: "“₹25,000”", exact: true }).click();
  assert.match(await page.locator('[role=button][aria-pressed=true]').innerText(), /₹25,000/);
});
await step("trace from phrase to card by keyboard", async () => {
  const phrase = page.getByRole("button", { name: /order cakes online/ }).first();
  await phrase.focus(); await page.keyboard.press("Enter");
  assert.equal(await phrase.getAttribute("aria-pressed"), "true");
  assert.match(await card("Features").getAttribute("class"), /card-on/);
});
await step("link an unused phrase, then undo", async () => {
  await page.getByRole("button", { name: /My cousin Ravi.*Not used/ }).click();
  await shot("3-trace", false);
  await page.getByLabel(/This phrase is not used/).selectOption("limits");
  await card("Limits: Confirmed").waitFor();
  await page.getByRole("button", { name: "Undo" }).click();
  await card("Limits: Missing").waitFor();
});
await step("add your own detail", async () => {
  await card("When it is done").getByRole("button", { name: "Add your own detail" }).click();
  await page.keyboard.type("Meera approves it on her phone");
  await page.getByRole("button", { name: "Save" }).click();
  await card("When it is done: Added by you").waitFor();
});
await step("copy the questions", async () => {
  await tab(/questions/); await page.getByRole("button", { name: "Copy questions" }).click();
  await page.getByRole("button", { name: "Copied" }).waitFor();
  const text = await clip();
  assert.match(text, /1\. You mentioned both "one-page site" and "home, menu and contact pages"/);
  await shot("4-questions");
});
await step("client reply loop", async () => {
  await page.getByLabel("Did the client reply?").fill("1. Three pages: home, menu and contact\n2. 20 March\n3. not sure, you decide");
  await page.getByRole("button", { name: "Update the decisions" }).click();
  await page.getByText(/^Updated:/).waitFor();
  await tab("decisions"); await card("Deadline: Confirmed").waitFor(); await card("Pages: Confirmed").waitFor();
  await page.getByRole("button", { name: /one-page site.*Answered in reply/ }).waitFor();
  await shot("5-after-reply");
});
await step("edit and copy the brief", async () => {
  await tab("brief"); const box = page.getByRole("textbox");
  const before = await box.inputValue();
  assert.match(before, /Meera approves it on her phone \(added by us, not stated by the client\)/);
  await shot("6-brief");
  await box.fill(`${before}\nMy note`); await page.getByRole("button", { name: "Copy brief" }).click();
  await page.getByRole("button", { name: "Copied" }).waitFor(); assert.match(await clip(), /My note$/);
  await page.getByRole("button", { name: "Rebuild from the decisions" }).click(); assert.equal(await box.inputValue(), before);
  await tab("checklist"); await shot("7-checklist");
});
await step("work survives a reload", async () => { await page.reload(); await card("Deadline: Confirmed").waitFor(); });
await step("no sideways scroll on a phone", async () => {
  await page.setViewportSize({ width: 375, height: 740 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await shot("9-phone");
  await page.setViewportSize({ width: 1366, height: 768 });
});
await step("start over clears the browser", async () => {
  await startOver(); assert.equal(await page.evaluate(() => localStorage.getItem("briefready:v3")), null);
});
await step("pasted HTML stays plain text", async () => {
  await write('<img src=x onerror="window.hacked=1"> I need a logo.');
  await page.getByRole("button", { name: "Read the message" }).click(); await card("What to build: Confirmed").waitFor();
  assert.equal(await page.evaluate(() => window.hacked), undefined); await startOver();
});

await step("bad input is explained, never cut off", async () => {
  await write("   \n "); assert.equal(await page.getByRole("button", { name: "Read the message" }).isEnabled(), false);
  await write("I need a website. " + "We like good food. ".repeat(500)); await page.getByText(/characters too long/).waitFor();
  assert.equal(await page.getByRole("button", { name: "Read the message" }).isEnabled(), false);
  for (const text of ["asdf qwer ;;;", "🎉🎉🔥", "मुझे एक वेबसाइट चाहिए"]) {
    await write(text); await page.getByRole("button", { name: "Read the message" }).click();
    await page.getByText("We found no project details").waitFor(); await startOver();
  }
});
await step("a repeated reply changes nothing", async () => {
  await write("Build a modern website quickly."); await page.getByRole("button", { name: "Read the message" }).click(); await tab(/questions/);
  for (const expected of [/^Updated: deadline/, /already added this reply/]) {
    await page.getByLabel("Did the client reply?").fill("1. 20 March"); await page.getByRole("button", { name: "Update the decisions" }).click();
    await page.getByText(expected).waitFor();
  }
  await startOver();
});

ready = true;
const MESSAGE = "I need a website with a contact form. Folks ought to pick a time slot. Regulars collect stamps. Budget is $500.";
await step("AI buttons stay after Start over, and after a failed check", async () => {
  const both = async () => {
    await page.getByRole("button", { name: "Read with AI" }).waitFor({ timeout: 1000 }); await page.getByRole("button", { name: "Read without AI" }).waitFor({ timeout: 1000 });
    assert.equal(await page.getByRole("button", { name: "Read the message" }).count(), 0);
  };
  slow = 1; await page.reload(); await both();
  await write(MESSAGE); await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => b.textContent === "Read with AI" && !b.disabled));
  const before = checks;
  for (let i = 0; i < 3; i++) { await write(MESSAGE); await page.getByRole("button", { name: "Read without AI" }).click(); await card("Budget: Confirmed").waitFor(); await startOver(); await both(); }
  await page.getByText(/shared by everyone using this site/).waitFor();
  assert.equal(checks, before); // The answer is remembered, so nothing can flicker.
});
await step("reading without AI sends nothing", async () => {
  await page.reload(); await page.getByRole("button", { name: "Read with AI" }).waitFor(); await write(MESSAGE); await shot("8-start-ai", false);
  await page.getByRole("button", { name: "Read without AI" }).click(); await card("Budget: Confirmed").waitFor();
  await page.getByRole("button", { name: "Sort with AI" }).click(); await page.getByRole("button", { name: "Cancel" }).click();
  assert.equal(sent, 0); await startOver();
});
await step("AI failure keeps the rule results", async () => {
  answer = () => ({ status: 502, json: { error: "The AI did not answer" } });
  await write(MESSAGE); await page.getByRole("button", { name: "Read with AI" }).click();
  await card("Budget: Confirmed").waitFor(); await page.getByText("The AI is sorting the message").waitFor();
  await page.getByText("You still have the results").waitFor(); await card("Budget: Confirmed").waitFor();
});
await step("AI sorts every line, and edits made meanwhile are kept", async () => {
  answer = (p) => ({ json: { picks: { deliverable: at(p, "website"), pages: [], features: [...at(p, "website"), ...at(p, "time slot"), ...at(p, "stamps")], content: [], deadline: [], budget: at(p, "$500"), done: [], limits: [], style: [] } } });
  await page.getByRole("button", { name: "Try again" }).click(); await page.getByRole("button", { name: "Send", exact: true }).click();
  await card("Limits").getByRole("button", { name: "Not needed" }).click();
  await page.getByText("2 lines need your check").waitFor(); await card("Limits: Added by you").waitFor();
  assert.equal(await card("Features").getByText("AI suggestion").count(), 2);
});
await step("each feature highlights its own line", async () => {
  for (const words of ["contact form", "Folks ought to pick a time slot", "Regulars collect stamps"]) {
    await card("Features").getByRole("button", { name: `“${words}”`, exact: true }).click();
    const on = page.locator("[role=button][aria-pressed=true]");
    assert.equal(await on.count(), 1); assert.ok((await on.innerText()).includes(words));
    assert.equal(await on.evaluate((e) => e.style.backgroundColor), "rgb(255, 226, 184)");
  }
  await shot("10-ai-sorted", false);
  await card("Features").getByRole("button", { name: "Features", exact: true }).click();
  assert.equal(await page.locator("[role=button][aria-pressed=true]").count(), 3);
});
await step("suggestions enter the brief only after yes", async () => {
  await tab("brief"); assert.doesNotMatch(await page.getByRole("textbox").inputValue(), /stamps/);
  await tab("decisions"); await card("Features").getByRole("button", { name: "Yes to all 2" }).click();
  await page.getByText("nothing left to check").waitFor();
  await tab("brief"); assert.match(await page.getByRole("textbox").inputValue(), /time slot", "Regulars collect stamps"/);
});
await step("sorted work survives a reload without asking the AI again", async () => {
  const before = sent; await page.reload(); await card("Features: Confirmed").waitFor(); assert.equal(sent, before);
});
errors.splice(0, errors.length, ...errors.filter((e) => !/502|ERR_FAILED/.test(e))); // The failures above are on purpose.
assert.deepEqual(errors, []);
console.log("ok no console errors");
await browser.close();
