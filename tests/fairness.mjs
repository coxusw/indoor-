import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
  headless: true,
  args: ["--no-sandbox"],
});
const errors = [];
async function open() {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(process.env.APP_URL || "http://localhost:4173/indoor-/");
  return p;
}
const page = await open();
const attendance = [
  "p0",
  "p1",
  "p2",
  "p3",
  "p4",
  "p6",
  "p7",
  "p8",
  "p11",
  "p12",
  "p13",
  "p14",
];
for (let i = 0; i < 15; i++)
  await page
    .locator(".attendance input")
    .nth(i)
    .setChecked(attendance.includes(`p${i}`));
await page.locator("input[type=date]").fill("2026-11-28");
await page
  .getByRole("button", { name: "Generate game plan", exact: true })
  .click();
await page.locator("#coaching-flyer").waitFor();
const plan = await page.evaluate(
  () => JSON.parse(localStorage.getItem("touchline-season-v1")).games[0].plan,
);
const seconds = Object.fromEntries(attendance.map((id) => [id, 0]));
for (const i of plan.intervals)
  for (const id of i.lineup) seconds[id] += Math.round((i.from - i.to) * 60);
const regular = attendance.filter((id) => !plan.keepers.includes(id));
assert.equal(plan.formation, "3-1-2");
assert(
  Math.max(...regular.map((id) => seconds[id])) -
    Math.min(...regular.map((id) => seconds[id])) <=
    60,
);
assert(plan.intervals.length - 1 <= 7);
const keeperFields = [];
for (const id of plan.keepers) {
  const field = plan.intervals
    .filter((i) => i.lineup.slice(1).includes(id))
    .reduce((sum, i) => sum + Math.round((i.from - i.to) * 60), 0);
  assert(field >= 180);
  keeperFields.push(field);
}
assert.equal(keeperFields[0], keeperFields[1]);
assert(
  (await page.locator("#coaching-flyer").innerText()).includes(
    "Equal non-goalkeeper time:",
  ),
);
await page.screenshot({
  path: "/tmp/touchline-fairness-mobile.png",
  fullPage: true,
});
const locked = await open();
await locked.locator(".lock-row select").first().selectOption("p0");
await locked
  .getByRole("button", { name: "Generate game plan", exact: true })
  .click();
await locked.locator("#coaching-flyer").waitFor({ timeout: 60000 });
const lp = await locked.evaluate(
  () => JSON.parse(localStorage.getItem("touchline-season-v1")).games[0].plan,
);
assert.equal(lp.intervals[0].lineup[1], "p0");
// Reproduce the user's failure: one player must cover midfield all game.
// Generation must continue, show the real range, and never require a remote solver.
const constrained = await open();
await constrained.evaluate(() => {
  const state = JSON.parse(localStorage.getItem("touchline-season-v1"));
  const g = state.games[0];
  g.date = "2026-11-28";
  g.opponent = "Phoenix";
  g.attendance = state.roster.slice(0, 12).map((p) => p.id);
  g.keepers = ["p8", "p11"];
  g.orderLocked = true;
  g.locks = { 4: "p0" };
  for (const p of state.roster)
    p.positions = p.id === "p0" ? ["M"] : ["D", "F"];
  localStorage.setItem("touchline-season-v1", JSON.stringify(state));
});
await constrained.reload();
const requests = [];
constrained.on("request", (r) => requests.push(r.url()));
await constrained
  .getByRole("button", { name: "Generate game plan", exact: true })
  .click();
await constrained.locator("#coaching-flyer").waitFor({ timeout: 15000 });
const cp = await constrained.evaluate(
  () => JSON.parse(localStorage.getItem("touchline-season-v1")).games[0].plan,
);
assert.equal(cp.policy, "near-even-v3");
assert.equal(cp.formation, "3-1-2");
assert.equal(cp.intervals[0].lineup[4], "p0");
let total = 0;
for (const i of cp.intervals) {
  assert.equal(new Set(i.lineup).size, 7);
  assert.equal(i.lineup[4], "p0");
  total += Math.round((i.from - i.to) * 60) * 7;
}
assert.equal(total, 294 * 60);
const text = await constrained.locator("#coaching-flyer").innerText();
assert(text.includes("Near-even non-goalkeeper time:"));
assert(!text.includes("Historical plan:"));
assert(!requests.some((url) => url.endsWith(".wasm")));
const [png] = await Promise.all([
  constrained.waitForEvent("download"),
  constrained.getByRole("button", { name: "PNG", exact: true }).click(),
]);
await png.saveAs("/tmp/touchline-near-even.png");
await constrained.screenshot({
  path: "/tmp/touchline-near-even-mobile.png",
  fullPage: true,
});
// Screenshot regression: thirteen attending, two primary keepers.
const thirteen = await open();
for (let i = 0; i < 15; i++)
  await thirteen
    .locator(".attendance input")
    .nth(i)
    .setChecked(!["p9", "p10"].includes(`p${i}`));
await thirteen.locator("input[type=date]").fill("2026-11-28");
await thirteen
  .getByRole("button", { name: "Generate game plan", exact: true })
  .click();
await thirteen.locator("#coaching-flyer").waitFor();
const tp = await thirteen.evaluate(
  () => JSON.parse(localStorage.getItem("touchline-season-v1")).games[0].plan,
);
const tm = {};
for (const i of tp.intervals)
  for (const id of i.lineup)
    tm[id] = (tm[id] || 0) + Math.round((i.from - i.to) * 60);
for (const id of tp.keepers) assert.equal(tm[id], 1890);
for (const id of Object.keys(tm).filter((id) => !tp.keepers.includes(id)))
  assert.equal(tm[id], 1260);
assert(
  (await thirteen.locator("#coaching-flyer").innerText()).includes(
    "Equal goalkeeper time: 31:30 total each",
  ),
);
await thirteen.screenshot({
  path: "/tmp/touchline-equal-keepers-mobile.png",
  fullPage: true,
});
assert.deepEqual(errors, []);
console.log(
  "Passed: equal goalkeeper field/total time, screenshot thirteen-player regression, near-even fallback, valid formation and downloads.",
);
await browser.close();
