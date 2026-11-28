import { beforeAll, describe, expect, it } from "vitest";
import {
  generate,
  initializeScheduler,
  initialRoster,
  initialState,
  roles,
  planRoles,
  stats,
  totals,
  transitions,
  validate,
  type Game,
  type Plan,
  type State,
} from "./engine";

beforeAll(async () => {
  await initializeScheduler();
});

function roster(count = 12): State {
  const state = initialState();
  const game = state.games[0];
  game.date = "2026-11-28";
  game.opponent = "Phoenix";
  game.attendance = [
    "p8",
    "p11",
    ...initialRoster
      .filter((player) => !["p8", "p11"].includes(player.id))
      .map((player) => player.id),
  ].slice(0, count);
  game.keepers = ["p8", "p11"];
  game.orderLocked = true;
  return state;
}

// Check the usable coaching plan independently of the engine's fairness policy.
function expectValidPlan(state: State, game: Game, plan: Plan) {
  expect(validate(plan, game.attendance)).toEqual([]);
  expect(plan.formation).toBe("3-1-2");
  expect(planRoles(plan)).toEqual(["GK", "D", "D", "D", "M", "F", "F"]);
  expect(plan.intervals[0].from).toBe(42);
  expect(plan.intervals.at(-1)!.to).toBe(0);
  let clock = 42;
  for (const interval of plan.intervals) {
    expect(interval.from).toBe(clock);
    expect(interval.to).toBeLessThan(interval.from);
    clock = interval.to;
    expect(interval.lineup).toHaveLength(7);
    expect(new Set(interval.lineup).size).toBe(7);
    expect(new Set([...interval.lineup, ...interval.bench])).toEqual(
      new Set(game.attendance),
    );
    expect(interval.bench.some((id) => interval.lineup.includes(id))).toBe(
      false,
    );
    interval.lineup.forEach((id, index) => {
      expect(game.attendance).toContain(id);
      if (index > 0) {
        const player = state.roster.find((candidate) => candidate.id === id)!;
        expect(player.positions).toContain(roles[index]);
      }
    });
    expect(interval.lineup[0]).toBe(plan.keepers[interval.from > 21 ? 0 : 1]);
  }
  const minutes = totals(plan);
  expect(
    Object.values(minutes.total).reduce(
      (sum, duration) => sum + Math.round(duration * 60),
      0,
    ),
  ).toBe(294 * 60);
  expect(minutes.goal[plan.keepers[0]]).toBe(21);
  expect(minutes.goal[plan.keepers[1]]).toBe(21);
  for (const id of plan.keepers)
    if (!plan.goalieFieldUnavailable?.includes(id))
      expect(minutes.total[id] - minutes.goal[id]).toBeGreaterThanOrEqual(3);
  if (game.attendance.length > 7 && !plan.keeperRestUnavailable) {
    expect(
      plan.intervals.find((interval) => interval.to === 21)!.bench,
    ).toContain(plan.keepers[1]);
  }
}

describe("Generation continues when exact equality is impossible", () => {
  it("generates a valid Phoenix plan when a sole eligible midfielder must play all 42 minutes", () => {
    const state = roster();
    const game = state.games[0];
    state.roster.forEach((player) => {
      player.positions = player.id === "p0" ? ["M"] : ["D", "F"];
    });
    game.locks = { 4: "p0" };
    const before = stats(state);
    const plan = generate(state, game, 844);
    expectValidPlan(state, game, plan);
    expect(
      plan.intervals.every((interval) => interval.lineup[4] === "p0"),
    ).toBe(true);
    expect(totals(plan).total.p0).toBe(42);
    const fieldMinutes = game.attendance
      .filter((id) => !plan.keepers.includes(id))
      .map((id) => Math.round(totals(plan).total[id] * 60));
    expect(new Set(fieldMinutes).size).toBeGreaterThan(1);
    expect(fieldMinutes.every((seconds) => seconds > 0)).toBe(true);
    expect(plan.warnings.join(" ")).toMatch(
      /differ|spread|range|unequal|approx|near|as close|prevent.*equal|cannot.*equal|not.*equal/i,
    );
    expect(stats(state)).toEqual(before);
    expect(game.record).toBeUndefined();
  }, 30000);

  it("keeps a chosen kickoff defender without requiring exact minutes to generate", () => {
    const state = roster();
    const game = state.games[0];
    game.locks = { 1: "p0" };
    const plan = generate(state, game, 845);
    expectValidPlan(state, game, plan);
    expect(plan.intervals[0].lineup[1]).toBe("p0");
    expect(game.plan).toBeUndefined();
    expect(game.record).toBeUndefined();
  }, 30000);

  it("keeps twelve-player minutes close to even while both keepers also play on the field", () => {
    const state = roster();
    const game = state.games[0];
    const plan = generate(state, game, 846);
    expectValidPlan(state, game, plan);
    const minutes = totals(plan);
    const regularSeconds = game.attendance
      .filter((id) => !plan.keepers.includes(id))
      .map((id) => Math.round(minutes.total[id] * 60));
    expect(
      Math.max(...regularSeconds) - Math.min(...regularSeconds),
    ).toBeLessThanOrEqual(60);
    for (const id of plan.keepers)
      expect(minutes.total[id] - minutes.goal[id]).toBeGreaterThanOrEqual(3);
    expect(transitions(plan).length).toBeLessThanOrEqual(7);
  });

  for (const count of [7, 8, 9, 10, 11, 12, 13, 14, 15]) {
    it(`still produces a valid usable plan with ${count} attending`, () => {
      const state = roster(count);
      const game = state.games[0];
      expectValidPlan(state, game, generate(state, game, 1000 + count));
    });
  }

  it("preserves 7v7 when the keepers are the only eligible midfielders and resting the incoming keeper is impossible", () => {
    const state = roster();
    const game = state.games[0];
    state.roster.forEach((player) => {
      player.positions = game.keepers.includes(player.id) ? ["M"] : ["D", "F"];
    });
    const plan = generate(state, game, 847);
    expectValidPlan(state, game, plan);
    expect(plan.keeperRestUnavailable).toBe(true);
    expect(
      plan.intervals.find((interval) => interval.to === 21)!.lineup,
    ).toContain("p11");
    expect(
      plan.intervals.every(
        (interval) =>
          interval.lineup[4] === (interval.from > 21 ? "p11" : "p8"),
      ),
    ).toBe(true);
    const minutes = totals(plan);
    for (const id of plan.keepers) {
      expect(minutes.total[id]).toBe(42);
      expect(minutes.goal[id]).toBe(21);
      expect(minutes.total[id] - minutes.goal[id]).toBe(21);
    }
    expect(plan.warnings.join(" ")).toMatch(
      /incoming goalkeeper.*cannot be benched.*halftime/i,
    );
  });

  it("generates with a clear field-time exception if a selected goalkeeper has no eligible field positions", () => {
    const state = roster(),
      game = state.games[0];
    state.roster.find((player) => player.id === "p8")!.positions = [];
    const plan = generate(state, game, 850);
    expectValidPlan(state, game, plan);
    const minutes = totals(plan);
    expect(plan.goalieFieldUnavailable).toContain("p8");
    expect(plan.goalieFieldUnavailable).not.toContain("p11");
    expect(minutes.total.p8).toBe(21);
    expect(minutes.goal.p8).toBe(21);
    expect(minutes.total.p11 - minutes.goal.p11).toBeGreaterThanOrEqual(3);
    expect(plan.warnings.join(" ")).toMatch(
      /field.*(?:unavailable|eligible|cannot|exception)|(?:unavailable|eligible|cannot|exception).*field/i,
    );
  });

  it("identifies an absent-player kickoff lock instead of reporting an equality failure", () => {
    const state = roster();
    const game = state.games[0];
    expect(game.attendance).not.toContain("p14");
    game.locks = { 1: "p14" };
    expect(() => generate(state, game, 848)).toThrow(
      /lock.*absent|absent.*lock/i,
    );
  });

  it("continues to reject duplicated on-field players in a corrupted near-even plan", () => {
    const state = roster();
    const game = state.games[0];
    const plan = generate(state, game, 849);
    expect(plan.policy).toBe("near-even-v3");
    const corrupt = structuredClone(plan);
    corrupt.intervals[0].lineup[1] = corrupt.intervals[0].lineup[2];
    expect(validate(corrupt, game.attendance)).toContain(
      "Exactly seven unique players required.",
    );
  });

  it("continues to reject fewer than seven available players", () => {
    const state = roster(6);
    expect(() => generate(state, state.games[0], 1)).toThrow(/seven|7v7/i);
  });

  it("continues to reject a game without two willing goalkeepers", () => {
    const state = roster();
    state.games[0].keepers = ["", ""];
    state.roster.forEach((player) => {
      player.willing = false;
    });
    expect(() => generate(state, state.games[0], 1)).toThrow(
      /goalkeeper|volunteer/i,
    );
  });
});
