import { beforeAll, describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  initializeScheduler,
  initialState,
  initialRoster,
  generate,
  validate,
  totals,
  transitions,
  stats,
  recordGame,
  outdated,
  newGame,
  roles,
  planRoles,
  clock,
  type State,
} from "./engine";
import Flyer, { flyerText } from "./Flyer";
import { parseBackup } from "./storage";
beforeAll(async () => {
  await initializeScheduler();
});
function setup(n = 10) {
  const s = initialState();
  s.games[0].attendance = [
    "p8",
    "p2",
    ...initialRoster
      .filter((p) => !["p8", "p2"].includes(p.id))
      .map((p) => p.id),
  ].slice(0, n);
  return s;
}
describe("Scheduling invariants", () => {
  for (const n of [7, 8, 9, 10, 11, 12, 13, 14, 15])
    it(`${n} attending: complete valid formation, half-time keepers, 294 minutes`, () => {
      for (const seed of [1, 23, 152]) {
        const s = setup(n),
          g = s.games[0],
          p = generate(s, g, seed);
        expect(validate(p, g.attendance)).toEqual([]);
        expect(p.keepers).toEqual(["p8", "p2"]);
        expect(p.intervals[0].from).toBe(42);
        expect(p.intervals.at(-1)!.to).toBe(0);
        for (const i of p.intervals) {
          expect(i.lineup).toHaveLength(7);
          expect(new Set(i.lineup).size).toBe(7);
          expect(roles).toEqual(["GK", "D", "D", "D", "M", "F", "F"]);
          expect(planRoles(p)).toEqual(roles);
          expect(p.formation).toBe("3-1-2");
          expect(i.lineup.every((id) => g.attendance.includes(id))).toBe(true);
        }
        const t = totals(p);
        const fieldMinutes = g.attendance
          .filter((id) => !p.keepers.includes(id))
          .map((id) => Math.round(t.total[id] * 60));
        expect(fieldMinutes.every((seconds) => seconds > 0)).toBe(true);
        for (const id of p.keepers) {
          expect(t.total[id] - t.goal[id]).toBeGreaterThanOrEqual(3);
          if (n === 7) expect(t.total[id] - t.goal[id]).toBe(21);
        }
        expect(Object.values(t.total).reduce((a, b) => a + b, 0)).toBeCloseTo(
          294,
          8,
        );
        expect(t.goal.p8).toBe(21);
        expect(t.goal.p2).toBe(21);
        if (n > 7)
          expect(p.intervals.find((i) => i.to === 21)!.bench).toContain("p2");
        else expect(p.warnings.join()).toContain("cannot rest");
      }
    });
  it("November 7 ten-player acceptance: rewarded keepers and equal field-player minutes", () => {
    const s = initialState(),
      g = s.games[0];
    for (const seed of [1, 42, 98765]) {
      const p = generate(s, g, seed),
        t = totals(p);
      expect(p.keepers).toEqual(["p8", "p2"]);
      expect(t.total.p8).toBe(35);
      expect(t.total.p2).toBe(35);
      for (const id of g.attendance.filter((id) => !p.keepers.includes(id)))
        expect(t.total[id]).toBe(28);
      expect(p.intervals.find((i) => i.to === 21)!.bench).toContain("p2");
    }
  });
  it("rejects fewer than seven and fewer than two willing keepers", () => {
    const s = setup(7);
    s.games[0].attendance.pop();
    expect(() => generate(s, s.games[0], 1)).toThrow(/seven/);
    const t = setup(10);
    t.roster.forEach((p) => (p.willing = false));
    expect(() => generate(t, t.games[0], 1)).toThrow(/goalkeepers/);
  });
  it("never uses unwilling goalkeepers without explicit manual override", () => {
    const s = setup(10),
      g = s.games[0];
    g.keepers = ["p0", "p1"];
    expect(() => generate(s, g, 1)).toThrow(/not willing/);
    g.override = true;
    g.orderLocked = true;
    expect(generate(s, g, 1).keepers).toEqual(["p0", "p1"]);
  });
  it("prefers primary keepers and does not carry November exception into future games", () => {
    const s = setup(15),
      g = s.games[0];
    g.date = "2026-11-14";
    const orders = new Set();
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const p = generate(s, g, seed);
      expect(p.keepers.slice().sort()).toEqual(["p11", "p8"]);
      orders.add(p.keepers[0]);
    }
    expect(orders.size).toBe(2);
    s.roster.find((p) => p.id === "p11")!.willing = false;
    expect(generate(s, g, 1).keepers.slice().sort()).toEqual(["p2", "p8"]);
  });
  it("draft regeneration never increments season statistics", () => {
    const s = setup(10),
      g = s.games[0];
    g.plan = generate(s, g, 1);
    g.version = g.plan.version;
    const before = stats(s);
    g.plan = generate(s, g, 2);
    g.version = g.plan.version;
    expect(stats(s)).toEqual(before);
    expect(s.games.filter((g) => g.record)).toHaveLength(0);
    s.games[0] = recordGame(g, s.roster);
    expect(s.games[0].record?.formation).toBe("3-1-2");
    const once = stats(s);
    expect(
      Object.values(once).reduce((sum, player) => sum + player.positions.D, 0),
    ).toBe(3);
    expect(
      Object.values(once).reduce((sum, player) => sum + player.positions.M, 0),
    ).toBe(1);
    expect(
      Object.values(once).reduce((sum, player) => sum + player.positions.F, 0),
    ).toBe(2);
    s.games[0] = recordGame(s.games[0], s.roster);
    expect(stats(s)).toEqual(once);
    expect(Object.values(once).reduce((a, b) => a + b.starts, 0)).toBe(7);
    expect(Object.values(once).reduce((a, b) => a + b.minutes, 0)).toBe(0);
    s.games[0] = recordGame(g, s.roster, true);
    expect(Object.values(stats(s)).reduce((a, b) => a + b.minutes, 0)).toBe(
      294,
    );
  });
  it("only kickoff players get starts, including a keeper starting in the field", () => {
    const s = setup(10),
      g = s.games[0];
    g.plan = generate(s, g, 42);
    s.games[0] = recordGame(g, s.roster);
    const h = stats(s);
    expect(h.p8.gkStarts).toBe(1);
    expect(h.p2.gkStarts).toBe(0);
    expect(h.p2.starts).toBe(g.plan.intervals[0].lineup.includes("p2") ? 1 : 0);
  });
  it("saved seed reproduces lineups; fresh seed varies them", () => {
    const s = setup(10),
      g = s.games[0];
    expect(generate(s, g, 123).intervals).toEqual(
      generate(s, g, 123).intervals,
    );
    expect(generate(s, g, 124).intervals).not.toEqual(
      generate(s, g, 123).intervals,
    );
  });
  it("manual locks, eligibility, saved game reload and edits preserve validity", () => {
    const s = setup(10),
      g = s.games[0];
    g.locks = { 1: "p0" };
    s.roster.find((p) => p.id === "p0")!.positions = ["D"];
    g.plan = generate(s, g, 1);
    g.version = g.plan.version;
    expect(g.plan.intervals[0].lineup[1]).toBe("p0");
    for (const i of g.plan.intervals)
      expect([1, 2, 3, -1]).toContain(i.lineup.indexOf("p0"));
    const loaded = parseBackup(JSON.stringify(s));
    expect(validate(loaded.games[0].plan!, g.attendance)).toEqual([]);
    expect(outdated(loaded.games[0], loaded.roster)).toBe(false);
    g.attendance.push("p10");
    expect(outdated(g, s.roster)).toBe(true);
    expect(() => recordGame(g, s.roster)).toThrow(/outdated/);
    g.plan = generate(s, g, 10);
    expect(validate(g.plan, g.attendance)).toEqual([]);
  });
  it("future drafts start with empty attendance", () => {
    expect(newGame("2026-11-14").attendance).toEqual([]);
  });
  it("flyer is rendered entirely from actual schedule and exact transition data", () => {
    const s = setup(10),
      g = s.games[0],
      p = generate(s, g, 123);
    const text = flyerText(g, p),
      html = renderToStaticMarkup(<Flyer game={g} plan={p} />);
    for (const i of p.intervals) {
      expect(text).toContain(`${clock(i.from)}–${clock(i.to)}`);
      for (const id of i.lineup) expect(html).toContain(p.names[id]);
    }
    for (const e of transitions(p)) {
      expect(text).toContain(
        `${clock(e.clock)} OUT: ${e.out.map((id) => p.names[id]).join(", ") || "None"} | IN: ${e.in.map((id) => p.names[id]).join(", ") || "None"}`,
      );
    }
    expect(html).toContain(`VERSION ${p.version}`);
    expect(html).toContain(`Seed ${p.seed}`);
    for (const [id, min] of Object.entries(totals(p).total))
      expect(text).toContain(`${p.names[id]}: total ${clock(min)}`);
  });
  it("flags impossible position constraints instead of inventing eligibility", () => {
    const s = setup(10);
    s.roster.forEach((p) => (p.positions = ["F"]));
    expect(() => generate(s, s.games[0], 1)).toThrow(/eligibility/);
  });
  it("history favors players with fewer starts per attendance", () => {
    const s = setup(10),
      g = s.games[0];
    g.plan = generate(s, g, 1);
    const recorded = recordGame(g, s.roster);
    s.games = [recorded];
    const h = stats(s);
    expect(h[recorded.record!.starters[0]].ratio).toBe(1);
    expect(h[g.plan.intervals[0].bench[0]].ratio).toBe(0);
  });
});

describe("42-minute duration correction", () => {
  it("uses corrected countdown events and flyer labels", () => {
    const s = initialState(),
      g = s.games[0],
      p = generate(s, g, 42);
    expect(p.durationMinutes).toBe(42);
    expect(p.intervals.every((i) => i.from <= 42 && i.to >= 0)).toBe(true);
    const html = renderToStaticMarkup(<Flyer game={g} plan={p} />);
    expect(html).toContain("42:00 / STARTING SEVEN");
    expect(html).toContain("21:00 halftime");
    expect(html).not.toContain("45:00");
    expect(flyerText(g, p)).toContain("42:00–");
    expect(flyerText(g, p)).toContain("Equal non-goalkeeper time:");
  });
  it("loads legacy backups and preserves history while invalidating old drafts", () => {
    const s = initialState(),
      g = s.games[0];
    const legacy = generate(s, g, 42);
    delete legacy.durationMinutes;
    delete legacy.formation;
    const legacyRoles = ["GK", "D", "D", "M", "F", "F", "F"] as const;
    expect(planRoles(legacy)).toEqual(legacyRoles);
    legacy.signature = JSON.stringify(["legacy-game-rules", g.date]);
    legacy.intervals = legacy.intervals.map((i) => ({
      ...i,
      from: (i.from * 15) / 14,
      to: (i.to * 15) / 14,
    }));
    expect(validate(legacy, g.attendance)).toEqual([]);
    const t = totals(legacy);
    g.plan = legacy;
    g.version = legacy.version;
    g.finalized = {
      plan: structuredClone(legacy),
      date: g.date,
      opponent: g.opponent,
    };
    g.record = {
      attendance: [...g.attendance],
      starters: [...legacy.intervals[0].lineup],
      roles: Object.fromEntries(
        legacy.intervals[0].lineup.map((id, i) => [id, legacyRoles[i]]),
      ),
      completed: true,
      minutes: t.total,
      gkMinutes: t.goal,
    };
    const saved = parseBackup(JSON.stringify(s));
    const before = stats(saved);
    expect(
      Object.values(before).reduce(
        (sum, player) => sum + player.positions.D,
        0,
      ),
    ).toBe(2);
    expect(
      Object.values(before).reduce(
        (sum, player) => sum + player.positions.M,
        0,
      ),
    ).toBe(1);
    expect(
      Object.values(before).reduce(
        (sum, player) => sum + player.positions.F,
        0,
      ),
    ).toBe(3);
    expect(Object.values(before).reduce((sum, p) => sum + p.minutes, 0)).toBe(
      315,
    );
    expect(outdated(saved.games[0], saved.roster)).toBe(true);
    expect(renderToStaticMarkup(<Flyer game={g} plan={legacy} />)).toContain(
      "45:00 / STARTING SEVEN",
    );
    saved.games[0].plan = generate(saved, saved.games[0], 23);
    expect(validate(saved.games[0].plan, saved.games[0].attendance)).toEqual(
      [],
    );
    expect(stats(saved)).toEqual(before);
    expect(saved.games[0].finalized).toEqual(g.finalized);
    expect(
      parseBackup(JSON.stringify(saved)).games[0].plan?.durationMinutes,
    ).toBe(42);
  });
});

it("twelve-player screenshot regression: near-even field minutes and field shifts for both keepers", () => {
  const s = initialState(),
    g = s.games[0];
  g.date = "2026-11-28";
  g.attendance = [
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
  const p = generate(s, g, 42),
    t = totals(p);
  expect(p.keepers.slice().sort()).toEqual(["p11", "p8"]);
  const regularSeconds = g.attendance
    .filter((id) => !p.keepers.includes(id))
    .map((id) => Math.round(t.total[id] * 60));
  expect(
    Math.max(...regularSeconds) - Math.min(...regularSeconds),
  ).toBeLessThanOrEqual(60);
  for (const id of p.keepers)
    expect(t.total[id] - t.goal[id]).toBeGreaterThanOrEqual(3);
  expect(transitions(p).length).toBeLessThanOrEqual(7);
  expect(p.formation).toBe("3-1-2");
  expect(renderToStaticMarkup(<Flyer game={g} plan={p} />)).toContain(
    "MINUTES / EVERY PLAYER COUNTS",
  );
  expect(validate(p, g.attendance)).toEqual([]);
});
it("prints exact seconds and never rounds a custom substitution to thirty seconds", () => {
  expect(clock(22.4)).toBe("22:24");
  expect(clock(33.6)).toBe("33:36");
  expect(clock(25.2)).toBe("25:12");
});
it("adds field shifts for both goalkeepers when fourteen attend", () => {
  const s = setup(14),
    g = s.games[0],
    p = generate(s, g, 42),
    t = totals(p);
  for (const id of p.keepers)
    expect(t.total[id] - t.goal[id]).toBeGreaterThanOrEqual(3);
  expect(validate(p, g.attendance)).toEqual([]);
});

describe("Legacy kickoff-lock migration", () => {
  for (const savedFormation of [undefined, "2-1-3"] as const) {
    it(`maps old kickoff locks once while preserving a ${savedFormation ?? "metadata-free"} recorded flyer`, () => {
      const state = initialState();
      const game = state.games[0];
      const legacy = generate(state, game, 233);
      if (savedFormation) legacy.formation = savedFormation;
      else delete legacy.formation;
      game.plan = structuredClone(legacy);
      game.finalized = {
        plan: structuredClone(legacy),
        date: game.date,
        opponent: game.opponent,
      };
      const recorded = structuredClone(game.finalized);
      delete game.formation;
      game.locks = {
        1: "p0",
        2: "p1",
        3: "p2",
        4: "p3",
        5: "p4",
        6: "p5",
      };
      const loaded = parseBackup(JSON.stringify(state));
      const migrated = loaded.games[0];
      expect(migrated.formation).toBe("3-1-2");
      expect(migrated.locks).toEqual({
        1: "p0",
        2: "p1",
        4: "p2",
        5: "p3",
        6: "p4",
      });
      expect(Object.values(migrated.locks)).not.toContain("p5");
      expect(migrated.lockMigrationWarning).toMatch(
        /third-forward lock was cleared/i,
      );
      expect(migrated.finalized).toEqual(recorded);
      expect(migrated.finalized!.plan.formation).toBe(savedFormation);
      expect(planRoles(migrated.finalized!.plan)).toEqual([
        "GK",
        "D",
        "D",
        "M",
        "F",
        "F",
        "F",
      ]);
      expect(outdated(migrated, loaded.roster)).toBe(true);
      const reloaded = parseBackup(JSON.stringify(loaded));
      expect(reloaded.games[0].locks).toEqual(migrated.locks);
      expect(reloaded.games[0].finalized).toEqual(recorded);
    });
  }
});
