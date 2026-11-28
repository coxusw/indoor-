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
assert.equal(new Set(regular.map((id) => seconds[id])).size, 1);
assert.equal(seconds[regular[0]], 1512);
assert.equal(plan.intervals.length - 1, 4);
assert(
  (await page.locator("#coaching-flyer").innerText()).includes(
    "Equal non-goalkeeper time: 25:12 each.",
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
assert.deepEqual(errors, []);
console.log(
  "Passed: twelve players equal at 25:12 with four events; exact clock labels; custom-position optimizer loads in browser and honors the locked defender.",
);
await browser.close();
