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
  assert.match(await card("Features").getAttribute("class"), /eef3fa/);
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
let ai = { status: 502, json: { error: "The AI did not answer" } }, sent = 0;
await page.route("**/api/ai", (r) => r.request().method() === "GET" ? r.fulfill({ json: { available: true } }) : (sent++, r.fulfill(ai)));
await step("AI asks first, and Cancel sends nothing", async () => {
  await page.reload(); await page.getByRole("button", { name: "Improve with AI" }).click();
  await page.getByText("Send these phrases to the AI?").waitFor(); await shot("8-ai-consent", false);
  await page.getByRole("button", { name: "Cancel" }).click(); assert.equal(sent, 0);
});
await step("AI failure loses nothing", async () => {
  await page.getByRole("button", { name: "Improve with AI" }).click(); await page.getByRole("button", { name: "Send", exact: true }).click();
  await page.getByText("have not changed").waitFor(); await card("Deadline: Confirmed").waitFor();
});
await step("AI picks wait for the user", async () => {
  ai = { status: 200, json: { picks: { limits: [1] } } };
  await page.getByRole("button", { name: "Try again" }).click(); await page.getByRole("button", { name: "Send", exact: true }).click();
  await card("Limits: Unclear").getByRole("button", { name: "Yes, this answers it" }).click();
  await card("Limits: Confirmed").waitFor();
});
errors.splice(0, errors.length, ...errors.filter((e) => !/502/.test(e))); // The failure above is on purpose.
await step("no sideways scroll on a phone", async () => {
  await page.setViewportSize({ width: 375, height: 740 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await shot("9-phone");
});
await step("start over clears the browser", async () => {
  page.once("dialog", (d) => d.accept()); await page.getByRole("button", { name: "Start over" }).click();
  await page.getByLabel("The client’s message").waitFor(); await shot("10-phone-start");
  assert.equal(await page.evaluate(() => localStorage.getItem("briefready:v2")), null);
});
await step("pasted HTML stays plain text", async () => {
  await page.getByLabel("The client’s message").fill('<img src=x onerror="window.hacked=1"> I need a logo.');
  await page.getByRole("button", { name: "Read the message" }).click(); await card("What to build: Confirmed").waitFor();
  assert.equal(await page.evaluate(() => window.hacked), undefined);
});
assert.deepEqual(errors, []);
console.log("ok no console errors");
await browser.close();
