import { beforeAll, describe, expect, it } from "vitest";
import {
  generate,
  initializeScheduler,
  initialRoster,
  initialState,
  planRoles,
  totals,
  validate,
  type Game,
  type Interval,
  type Plan,
  type State,
} from "./engine";
import { parseBackup } from "./storage";

beforeAll(async () => {
  await initializeScheduler();
});

function roster(count = 13): State {
  const state = initialState();
  const game = state.games[0];
  game.date = "2026-11-28";
  game.opponent = "Phoenix";
  game.attendance = [
    "p11",
    "p8",
    ...initialRoster
      .filter((player) => !["p11", "p8"].includes(player.id))
      .map((player) => player.id),
  ].slice(0, count);
  game.keepers = ["p11", "p8"];
  game.orderLocked = true;
  return state;
}

function goalkeeperFieldSeconds(plan: Plan) {
  const minutes = totals(plan);
  return plan.keepers.map((id) =>
    Math.round((minutes.total[id] - minutes.goal[id]) * 60),
  );
}

function expectValid(state: State, game: Game, plan: Plan) {
  expect(validate(plan, game.attendance)).toEqual([]);
  expect(plan.formation).toBe("3-1-2");
  expect(planRoles(plan)).toEqual(["GK", "D", "D", "D", "M", "F", "F"]);
  const minutes = totals(plan);
  expect(
    Object.values(minutes.total).reduce(
      (sum, value) => sum + Math.round(value * 60),
      0,
    ),
  ).toBe(294 * 60);
  for (const id of plan.keepers) {
    expect(minutes.goal[id]).toBe(21);
  }
  for (const interval of plan.intervals) {
    expect(new Set(interval.lineup).size).toBe(7);
    expect(interval.lineup).toHaveLength(7);
    expect(new Set([...interval.lineup, ...interval.bench])).toEqual(
      new Set(game.attendance),
    );
    interval.lineup.forEach((id, slot) => {
      expect(game.attendance).toContain(id);
      if (slot > 0) {
        expect(
          state.roster.find((player) => player.id === id)!.positions,
        ).toContain(planRoles(plan)[slot]);
      }
    });
  }
}

function expectEqualKeeperFieldTime(plan: Plan) {
  const [first, second] = goalkeeperFieldSeconds(plan);
  expect(first).toBeGreaterThanOrEqual(180);
  expect(second).toBe(first);
  expect(plan.keeperFieldPolicy).toBe("equal");
}

describe("Equal playing time for the two selected goalkeepers", () => {
  for (const count of [7, 8, 9, 10, 11, 12, 13, 14, 15]) {
    it(`gives both keepers equal field seconds with ${count} attending`, () => {
      for (const seed of [1, 844, 43010]) {
        const state = roster(count);
        const game = state.games[0];
        const plan = generate(state, game, seed);
        expectValid(state, game, plan);
        expectEqualKeeperFieldTime(plan);
        if (count === 7) {
          expect(goalkeeperFieldSeconds(plan)).toEqual([21 * 60, 21 * 60]);
        }
      }
    });
  }

  it("corrects the thirteen-player Emerson/Maddie screenshot while keeping regular players at 21 minutes", () => {
    const state = roster();
    const game = state.games[0];
    const plan = generate(state, game, 845);
    const minutes = totals(plan);
    expectValid(state, game, plan);
    expectEqualKeeperFieldTime(plan);
    expect(plan.keepers).toEqual(["p11", "p8"]);
    expect(goalkeeperFieldSeconds(plan)).toEqual([630, 630]);
    expect(minutes.total.p11).toBe(31.5);
    expect(minutes.total.p8).toBe(31.5);
    for (const id of game.attendance.filter(
      (id) => !plan.keepers.includes(id),
    )) {
      expect(minutes.total[id]).toBe(21);
    }
  });

  it("keeps a kickoff defender lock while giving both keepers equal field time", () => {
    const state = roster();
    const game = state.games[0];
    game.locks = { 1: "p0" };
    const plan = generate(state, game, 846);
    expectValid(state, game, plan);
    expect(plan.intervals[0].lineup[1]).toBe("p0");
    expectEqualKeeperFieldTime(plan);
  }, 30000);

  it("retains equal keeper field time when a sole midfielder forces unequal regular-player minutes", () => {
    const state = roster(12);
    const game = state.games[0];
    state.roster.forEach((player) => {
      player.positions = player.id === "p0" ? ["M"] : ["D", "F"];
    });
    game.locks = { 4: "p0" };
    const plan = generate(state, game, 847);
    expectValid(state, game, plan);
    expect(totals(plan).total.p0).toBe(42);
    expectEqualKeeperFieldTime(plan);
  }, 30000);

  it("documents an eligibility exception when one keeper cannot play any field position", () => {
    const state = roster(12);
    const game = state.games[0];
    state.roster.find((player) => player.id === "p8")!.positions = [];
    const plan = generate(state, game, 848);
    expectValid(state, game, plan);
    expect(plan.keeperFieldPolicy).toBe("eligibility-exception");
    expect(plan.goalieFieldUnavailable).toContain("p8");
    const minutes = totals(plan);
    expect(minutes.total.p8).toBe(21);
    expect(minutes.goal.p8).toBe(21);
    expect(
      Math.round((minutes.total.p11 - minutes.goal.p11) * 60),
    ).toBeGreaterThanOrEqual(180);
    expect(plan.warnings.join(" ")).toMatch(
      /field.*(?:unavailable|eligible|cannot|exception)|(?:unavailable|eligible|cannot|exception).*field/i,
    );
  }, 30000);

  it("rejects unequal keeper field minutes under the new equal policy even if both still get field time", () => {
    const state = roster();
    const game = state.games[0];
    const plan = generate(state, game, 849);
    const corrupt = structuredClone(plan);
    const incoming = plan.keepers[1];
    const index = corrupt.intervals.findIndex(
      (interval) =>
        interval.lineup.indexOf(incoming) > 0 &&
        interval.from - interval.to > 3,
    );
    expect(index).toBeGreaterThanOrEqual(0);
    const original = corrupt.intervals[index];
    const replacement = original.bench.find(
      (id) => !plan.keepers.includes(id),
    )!;
    const shortened: Interval = {
      ...original,
      to: original.from - 2,
      lineup: original.lineup.map((id) => (id === incoming ? replacement : id)),
      bench: original.bench.map((id) => (id === replacement ? incoming : id)),
    };
    corrupt.intervals.splice(index, 1, shortened, {
      ...original,
      from: original.from - 2,
    });
    const fieldSeconds = goalkeeperFieldSeconds(corrupt);
    expect(fieldSeconds.every((seconds) => seconds >= 180)).toBe(true);
    expect(fieldSeconds[0]).not.toBe(fieldSeconds[1]);
    expect(validate(corrupt, game.attendance).join(" ")).toMatch(
      /goalkeeper.*equal|equal.*goalkeeper|keeper.*field.*equal|equal.*keeper.*field/i,
    );
  });
});

function legacyUnequalKeeperPlan(state: State): Plan {
  const game = state.games[0];
  const [first, second] = game.keepers;
  const regular = game.attendance.filter((id) => !game.keepers.includes(id));
  const fields = [
    [...regular.slice(0, 5), second],
    [regular[0], regular[1], regular[2], regular[5], regular[6], regular[7]],
    regular.slice(5, 11),
    [regular[3], regular[4], regular[8], regular[9], regular[10], first],
  ];
  const clocks = [42, 35, 21, 14, 0];
  return {
    durationMinutes: 42,
    seed: 1,
    version: 1,
    signature: "legacy-snapshot",
    keepers: [first, second],
    intervals: fields.map((field, index) => {
      const lineup = [index < 2 ? first : second, ...field];
      return {
        from: clocks[index],
        to: clocks[index + 1],
        lineup,
        bench: game.attendance.filter((id) => !lineup.includes(id)),
      };
    }),
    warnings: [],
    names: Object.fromEntries(
      state.roster
        .filter((player) => game.attendance.includes(player.id))
        .map((player) => [player.id, player.name]),
    ),
    generatedAt: "2026-11-28T00:00:00.000Z",
  };
}

describe("Legacy unequal goalkeeper snapshots remain readable", () => {
  for (const formation of [undefined, "2-1-3", "3-1-2"] as const) {
    it(`keeps an unequal keeper snapshot with ${formation ?? "missing"} formation metadata valid`, () => {
      const state = roster();
      const game = state.games[0];
      const legacy = legacyUnequalKeeperPlan(state);
      if (formation) legacy.formation = formation;
      expect(legacy.keeperFieldPolicy).toBeUndefined();
      expect(goalkeeperFieldSeconds(legacy)).toEqual([14 * 60, 7 * 60]);
      expect(validate(legacy, game.attendance)).toEqual([]);
      game.plan = structuredClone(legacy);
      game.finalized = {
        plan: structuredClone(legacy),
        date: game.date,
        opponent: game.opponent,
      };
      const loaded = parseBackup(JSON.stringify(state));
      expect(loaded.games[0].finalized!.plan).toEqual(legacy);
      expect(
        validate(loaded.games[0].finalized!.plan, game.attendance),
      ).toEqual([]);
    });
  }
});
