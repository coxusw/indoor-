import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const dir = process.env.ARTIFACT_DIR || "/tmp/touchline-artifacts";
await (await import("node:fs/promises")).mkdir(dir, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
  headless: true,
  args: ["--no-sandbox"],
});
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
});
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(process.env.APP_URL || "http://localhost:5173/indoor-/");
await page
  .getByRole("heading", { name: "Game Planner", exact: true })
  .waitFor();
assert.equal(await page.locator(".attendance input:checked").count(), 10);
await page.screenshot({ path: `${dir}/planner-mobile.png`, fullPage: true });
await page
  .getByRole("button", { name: "Generate game plan", exact: true })
  .click();
await page.locator("#coaching-flyer").waitFor();
await page.screenshot({ path: `${dir}/flyer-mobile.png`, fullPage: true });
let s = await page.evaluate(() =>
  JSON.parse(localStorage.getItem("touchline-season-v1")),
);
assert(!s.games[0].record);
let p = s.games[0].plan;
assert.equal(p.durationMinutes, 42);
assert.equal(p.intervals[0].from, 42);
assert.equal(
  p.intervals.reduce((sum, i) => sum + (i.from - i.to) * i.lineup.length, 0),
  294,
);
assert(
  (await page.locator("#coaching-flyer").innerText()).includes(
    "21:00 halftime",
  ),
);
assert.deepEqual(p.keepers, ["p8", "p2"]);
assert(p.intervals.find((i) => i.to === 21).bench.includes("p2"));
const [download] = await Promise.all([
  page.waitForEvent("download"),
  page.getByRole("button", { name: "PNG", exact: true }).click(),
]);
await download.saveAs(`${dir}/flyer-export.png`);
assert(
  (await (await import("node:fs/promises")).stat(`${dir}/flyer-export.png`))
    .size > 10000,
);
await page
  .getByRole("button", { name: "Confirm Kickoff / Record Starters" })
  .click();
s = await page.evaluate(() =>
  JSON.parse(localStorage.getItem("touchline-season-v1")),
);
assert.equal(s.games[0].record.starters.length, 7);
assert.equal(s.games[0].record.completed, false);
page.on("dialog", (d) => d.accept());
await page
  .getByRole("button", { name: "Complete game / Record minutes" })
  .click();
await page.reload();
await page.getByRole("button", { name: "Open navigation" }).click();
await page.getByRole("button", { name: "Season Tracker" }).click();
await page
  .getByRole("heading", { name: "Season Tracker", exact: true })
  .waitFor();
assert.equal(await page.locator("tbody tr").count(), 15);
await page.getByRole("button", { name: "New game", exact: true }).click();
assert.equal(await page.locator(".attendance input:checked").count(), 0);
await page.getByRole("button", { name: "Open navigation" }).click();
await page.getByRole("button", { name: "Saved Games", exact: true }).click();
assert.equal(await page.locator(".saved-game").count(), 2);
await page
  .locator(".saved-game")
  .filter({ hasText: "Completed" })
  .getByRole("button", { name: "Open", exact: true })
  .click();
await page.locator("#coaching-flyer").waitFor();
await page.emulateMedia({ media: "print" });
await page.pdf({
  path: `${dir}/coaching-flyer.pdf`,
  format: "Letter",
  printBackground: true,
  preferCSSPageSize: true,
});
await page.emulateMedia({ media: "screen" });
await page.setViewportSize({ width: 1440, height: 1050 });
await page.getByRole("button", { name: "Game Planner", exact: true }).click();
await page.screenshot({ path: `${dir}/planner-desktop.png`, fullPage: true });
// Editing attendance invalidates a draft while preserving committed results and snapshot.
const committed = await page.evaluate(() =>
  JSON.parse(localStorage.getItem("touchline-season-v1")).games.find(
    (g) => g.record,
  ),
);
await page.locator(".attendance input").first().uncheck();
await page.locator(".status.outdated").waitFor();
await page
  .getByRole("button", { name: "Generated Flyer", exact: true })
  .click();
assert(
  await page
    .getByRole("button", { name: "Print / PDF", exact: true })
    .isDisabled(),
);
await page.getByRole("button", { name: "Regenerate", exact: true }).click();
await page.getByText("Version 2 generated.", { exact: false }).waitFor();
const changed = await page.evaluate(() =>
  JSON.parse(localStorage.getItem("touchline-season-v1")).games.find(
    (g) => g.record,
  ),
);
assert.deepEqual(changed.record, committed.record);
assert.deepEqual(changed.finalized, committed.finalized);
assert.equal(changed.attendance.length, 9);
await page.getByRole("button", { name: "Saved Games", exact: true }).click();
await page.getByRole("button", { name: "Recorded plan", exact: true }).click();
assert(
  (await page.locator("#coaching-flyer").innerText()).includes("10 attending"),
);
await page
  .getByRole("button", { name: "Roster & Goalkeepers", exact: true })
  .click();
const [backup] = await Promise.all([
  page.waitForEvent("download"),
  page.getByRole("button", { name: "Export Backup", exact: true }).click(),
]);
await backup.saveAs(`${dir}/season.json`);
const backed = JSON.parse(
  await (
    await import("node:fs/promises")
  ).readFile(`${dir}/season.json`, "utf8"),
);
assert.equal(backed.games.length, 2);
await page.locator("input[type=file]").setInputFiles(`${dir}/season.json`);
await page.getByText("Season backup imported.", { exact: true }).waitFor();
assert.deepEqual(errors, []);
console.log(
  "Browser checks passed: iPhone attendance → generation → PNG → kickoff → completion → reload → season → empty future draft → saved flyer → print PDF. No browser exceptions.",
);
await browser.close();
