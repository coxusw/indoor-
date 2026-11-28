import { balancedRotation } from "./optimizer";
export { initializeScheduler } from "./optimizer";
export const GAME_MINUTES = 42;
export const HALF_MINUTES = GAME_MINUTES / 2;
export type Formation = "3-1-2" | "2-1-3";
export type Position = "D" | "M" | "F";
export type Role = "GK" | Position;
export interface Player {
  id: string;
  name: string;
  willing: boolean;
  priority: number;
  positions: Position[];
  active: boolean;
}
export interface Interval {
  from: number;
  to: number;
  lineup: string[];
  bench: string[];
}
export interface Plan {
  keeperFieldPolicy?: "equal" | "eligibility-exception";
  formation?: Formation;
  goalieFieldUnavailable?: string[];
  policy?: "equal-time-v2" | "near-even-v3";
  keeperRestUnavailable?: boolean;
  durationMinutes?: 42 | 45; // Missing on legacy 45-minute plans.
  seed: number;
  version: number;
  signature: string;
  keepers: [string, string];
  intervals: Interval[];
  warnings: string[];
  names: Record<string, string>;
  generatedAt: string;
}
export interface Game {
  formation?: Formation;
  lockMigrationWarning?: string;
  id: string;
  date: string;
  opponent: string;
  attendance: string[];
  keepers: [string, string];
  override: boolean;
  orderLocked: boolean;
  locks: Record<number, string>;
  version: number;
  plan?: Plan;
  finalized?: { plan: Plan; date: string; opponent: string };
  record?: {
    formation?: Formation;
    durationMinutes?: 42 | 45;
    attendance: string[];
    starters: string[];
    roles: Record<string, Role>;
    completed: boolean;
    minutes: Record<string, number>;
    gkMinutes: Record<string, number>;
  };
}
export interface State {
  schema: 1;
  roster: Player[];
  games: Game[];
}
export const roles: Role[] = ["GK", "D", "D", "D", "M", "F", "F"];
export function planRoles(p: Plan): Role[] {
  return p.formation === "3-1-2" ? roles : ["GK", "D", "D", "M", "F", "F", "F"];
}
export const initialRoster: Player[] = [
  "Allysson Solis",
  "Amelia Cox",
  "Isabella Mikesic (Izzy)",
  "Jocelyn Silveyra",
  "Lanie Collins",
  "Lexi Parker",
  "Lilly Minton",
  "Lily Dorsuleski",
  "Maddie Burgos",
  "Makaela Stoneburber (Mak)",
  "Beth Yock",
  "Emerson Miller",
  "Manhattan Rosenbaum (Hattie)",
  "Kristy Terry",
  "Margot Servin",
].map((name, i) => ({
  id: `p${i}`,
  name,
  willing: [2, 8, 9, 11].includes(i),
  priority: [8, 11].includes(i) ? 0 : i === 2 ? 1 : i === 9 ? 2 : 3,
  positions: ["D", "M", "F"],
  active: true,
}));
export function newGame(date = new Date().toLocaleDateString("en-CA")): Game {
  return {
    id: crypto.randomUUID(),
    formation: "3-1-2",
    date,
    opponent: "",
    attendance: [],
    keepers: ["", ""],
    override: false,
    orderLocked: false,
    locks: {},
    version: 0,
  };
}
export function initialState(): State {
  const g = newGame("2026-11-07");
  g.attendance = initialRoster.slice(0, 10).map((p) => p.id);
  return { schema: 1, roster: structuredClone(initialRoster), games: [g] };
}
export function stats(state: State) {
  return Object.fromEntries(
    state.roster.map((p) => {
      let attended = 0,
        starts = 0,
        gkStarts = 0,
        firstGK = 0,
        minutes = 0,
        gkMinutes = 0;
      const positions = { D: 0, M: 0, F: 0 };
      for (const g of state.games) {
        const r = g.record;
        if (!r) continue;
        if (r.attendance.includes(p.id)) attended++;
        if (r.starters.includes(p.id)) {
          starts++;
          const role = r.roles[p.id];
          if (role === "GK") {
            gkStarts++;
            firstGK++;
          } else if (role) positions[role]++;
        }
        if (r.completed) {
          minutes += r.minutes[p.id] || 0;
          gkMinutes += r.gkMinutes[p.id] || 0;
        }
      }
      return [
        p.id,
        {
          attended,
          starts,
          gkStarts,
          firstGK,
          minutes,
          gkMinutes,
          positions,
          ratio: attended ? starts / attended : 0,
        },
      ];
    }),
  );
}
export function signature(g: Game, roster: Player[]) {
  return JSON.stringify([
    GAME_MINUTES,
    "3-1-2-equal-keepers-v5",
    g.date,
    g.attendance.slice().sort(),
    g.keepers,
    g.override,
    g.orderLocked,
    g.locks,
    roster.filter((p) => g.attendance.includes(p.id)),
  ]);
}
export function outdated(g: Game, roster: Player[]) {
  return !!g.plan && g.plan.signature !== signature(g, roster);
}
export function random(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function totals(plan: Plan) {
  const total: Record<string, number> = {},
    goal: Record<string, number> = {};
  for (const i of plan.intervals) {
    for (const id of [...i.lineup, ...i.bench]) {
      total[id] ??= 0;
      goal[id] ??= 0;
    }
    for (const id of i.lineup) total[id] += Math.round((i.from - i.to) * 60);
    goal[i.lineup[0]] += Math.round((i.from - i.to) * 60);
  }
  for (const id of Object.keys(total)) {
    total[id] /= 60;
    goal[id] /= 60;
  }
  return { total, goal };
}
export function transitions(plan: Plan) {
  const scheduleRoles = planRoles(plan);
  return plan.intervals.slice(1).map((i, k) => {
    const prev = plan.intervals[k];
    return {
      clock: i.from,
      out: prev.lineup.filter((id) => !i.lineup.includes(id)),
      in: i.lineup.filter((id) => !prev.lineup.includes(id)),
      moves: i.lineup.flatMap((id, r) =>
        prev.lineup.includes(id) && prev.lineup.indexOf(id) !== r
          ? [
              {
                id,
                from: scheduleRoles[prev.lineup.indexOf(id)],
                to: scheduleRoles[r],
              },
            ]
          : [],
      ),
    };
  });
}
function match(
  players: Player[],
  gk: string,
  rand: () => number,
  locked: Record<number, string> = {},
  previous: string[] = [],
): string[] | null {
  const slots = [1, 2, 3, 4, 5, 6].sort(
    (a, b) => Number(!!locked[b]) - Number(!!locked[a]),
  );
  const result = [gk];
  const used = new Set([gk]);
  function visit(k: number): boolean {
    if (k === 6) return true;
    const r = slots[k];
    const candidates = players
      .filter(
        (p) =>
          !used.has(p.id) &&
          p.positions.includes(roles[r] as Position) &&
          (!locked[r] || locked[r] === p.id),
      )
      .map((p) => ({ p, score: (previous[r] === p.id ? 2 : 0) + rand() }))
      .sort((a, b) => b.score - a.score);
    for (const { p } of candidates) {
      used.add(p.id);
      result[r] = p.id;
      if (visit(k + 1)) return true;
      used.delete(p.id);
    }
    return false;
  }
  return visit(0) ? result : null;
}
export function generate(state: State, g: Game, seed: number): Plan {
  const attending = state.roster.filter(
    (p) => g.attendance.includes(p.id) && p.active,
  );
  if (attending.length !== g.attendance.length)
    throw Error(
      "Attendance includes a removed or unknown player. Update attendance.",
    );
  if (attending.length < 7)
    throw Error(
      "Select at least seven players. A valid 7v7 plan cannot play short.",
    );
  const rand = random(seed),
    history = stats(state);
  let chosen: string[] = [];
  if (g.keepers.some(Boolean)) {
    if (!g.keepers.every(Boolean))
      throw Error("Choose both manual goalkeepers, or set both to automatic.");
    chosen = [...g.keepers];
  } else {
    chosen = attending
      .filter((p) => p.willing)
      .map((p) => ({ p, jitter: rand() }))
      .sort((a, b) => a.p.priority - b.p.priority || a.jitter - b.jitter)
      .slice(0, 2)
      .map((x) => x.p.id);
  }
  if (
    new Set(chosen).size !== 2 ||
    chosen.some((id) => !attending.some((p) => p.id === id))
  )
    throw Error(
      "Two different available goalkeepers are required. Choose two volunteers or use an explicit manual override.",
    );
  if (
    !g.override &&
    chosen.some((id) => !attending.find((p) => p.id === id)!.willing)
  )
    throw Error(
      "A chosen goalkeeper is not willing. Enable the explicit manual override or select a willing volunteer.",
    );
  if (!g.orderLocked) {
    chosen.sort();
    const a = history[chosen[0]]?.firstGK || 0,
      b = history[chosen[1]]?.firstGK || 0;
    const prob = 1 / (1 + Math.exp((a - b) * 0.8));
    if (rand() > prob) chosen.reverse();
    if (g.date === "2026-11-07" && !g.keepers.some(Boolean)) {
      if (g.attendance.includes("p8")) {
        chosen = [
          "p8",
          g.attendance.includes("p2") &&
          attending.find((p) => p.id === "p2")?.willing
            ? "p2"
            : chosen.find((id) => id !== "p8") || "",
        ];
      } else if (chosen.includes("p2"))
        chosen = [chosen.find((id) => id !== "p2")!, "p2"];
    }
  }
  if (
    chosen.some(
      (id) =>
        !id || (!g.override && !attending.find((p) => p.id === id)?.willing),
    )
  )
    throw Error(
      "The November 7 keeper override needs a willing replacement. Select two keepers manually.",
    );
  if (g.locks[0] && g.locks[0] !== chosen[0])
    throw Error(
      "The kickoff GK lock conflicts with the first-half goalkeeper. Set the goalkeeper order explicitly.",
    );
  const n = attending.length,
    keepers = chosen as [string, string];
  const startingCosts = Object.fromEntries(
    attending.map((p) => [
      p.id,
      (history[p.id]?.ratio || 0) * 0.02 - rand() * 0.01,
    ]),
  );
  const optimized = balancedRotation(
    attending,
    keepers,
    g,
    seed,
    startingCosts,
  );
  let remaining = GAME_MINUTES * 60;
  const best: Interval[] = [];
  for (const shift of optimized.intervals) {
    const lineup =
      shift.lineup ??
      match(
        attending.filter((p) => shift.field.includes(p.id)),
        shift.gk,
        rand,
        best.length === 0 ? g.locks : {},
        best.at(-1)?.lineup,
      );
    if (!lineup)
      throw Error(
        "Position eligibility or kickoff locks cannot fill the formation. Broaden eligible positions or release a lock.",
      );
    const next: Interval = {
      from: remaining / 60,
      to: (remaining - shift.seconds) / 60,
      lineup,
      bench: attending.filter((p) => !lineup.includes(p.id)).map((p) => p.id),
    };
    const previous = best.at(-1);
    if (previous && previous.lineup.every((id, r) => id === lineup[r]))
      previous.to = next.to;
    else best.push(next);
    remaining -= shift.seconds;
  }
  if (!best.length)
    throw Error(
      "A valid formation could not be found with these eligible positions and kickoff locks. Check the positions or clear a conflicting lock.",
    );
  const plan: Plan = {
    seed,
    durationMinutes: GAME_MINUTES,
    policy: "near-even-v3",
    formation: "3-1-2",
    goalieFieldUnavailable: optimized.goalieFieldUnavailable,
    keeperFieldPolicy: optimized.keeperFieldPolicy,
    version: g.version + 1,
    signature: signature(g, state.roster),
    keepers,
    intervals: best,
    keeperRestUnavailable: optimized.keeperRestUnavailable,
    warnings: [],
    names: Object.fromEntries(attending.map((p) => [p.id, p.name])),
    generatedAt: new Date().toISOString(),
  };
  if (n === 7)
    plan.warnings.push(
      "Only seven attend: the incoming goalkeeper cannot rest before halftime without playing short. All seven stay on the field.",
    );
  const tt = totals(plan);
  if (g.lockMigrationWarning) plan.warnings.push(g.lockMigrationWarning);
  for (const id of optimized.goalieFieldUnavailable || [])
    plan.warnings.push(
      `${plan.names[id]} cannot be given field time with the configured eligible positions. Update her field eligibility to enable the goalkeeper field-time reward.`,
    );
  if (
    n > 7 &&
    keepers.some((id) => tt.total[id] - tt.goal[id] < GAME_MINUTES / 3)
  )
    plan.warnings.push(
      "Equal minutes and fewer substitution events can reduce the goalkeeper field-time bonus. Review the totals below.",
    );
  const field = attending
    .filter((p) => !keepers.includes(p.id))
    .map((p) => Math.round(tt.total[p.id] * 60));
  const spread = Math.max(...field) - Math.min(...field);
  if (spread > 0)
    plan.warnings.push(
      `Minutes are as close to even as possible with the current positions and locks: non-goalkeepers range from ${clock(Math.min(...field) / 60)} to ${clock(Math.max(...field) / 60)} (${clock(spread / 60)} difference).`,
    );
  else
    plan.warnings.push(
      "Non-goalkeepers receive equal playing time in this compact rotation.",
    );
  if (optimized.keeperRestUnavailable)
    plan.warnings.push(
      "The incoming goalkeeper cannot be benched before halftime with the configured field eligibility. She stays on the field to preserve 7v7, then takes over in goal.",
    );
  const errors = validate(plan, g.attendance);
  if (errors.length) throw Error(errors.join(" "));
  return plan;
}
export function validate(p: Plan, attendance: string[]) {
  const errors: string[] = [];
  const duration = planDuration(p);
  const half = duration / 2;
  let clock: number = duration;
  for (const i of p.intervals) {
    if (i.from !== clock || i.to >= i.from)
      errors.push("Timeline gap or overlap.");
    clock = i.to;
    if (i.lineup.length !== 7 || new Set(i.lineup).size !== 7)
      errors.push("Exactly seven unique players required.");
    if (
      [...i.lineup, ...i.bench].some((id) => !attendance.includes(id)) ||
      new Set([...i.lineup, ...i.bench]).size !== attendance.length ||
      i.bench.some((id) => i.lineup.includes(id))
    )
      errors.push("Invalid attendance or bench.");
    if (
      i.lineup[0] !== p.keepers[i.from > half ? 0 : 1] ||
      (i.from > half && i.to < half)
    )
      errors.push("Invalid halftime keeper split.");
  }
  if (clock !== 0) errors.push("Timeline must end at zero.");
  const t = totals(p);
  if (
    Object.values(t.total).reduce((a, b) => a + Math.round(b * 60), 0) !==
    duration * 7 * 60
  )
    errors.push(`Minutes must total ${duration * 7}.`);
  if (
    p.keepers[0] === p.keepers[1] ||
    p.keepers.some((id) => t.goal[id] !== half)
  )
    errors.push("Two keepers must cover one half each.");
  if (
    attendance.length > 7 &&
    !p.keeperRestUnavailable &&
    !p.intervals.find((i) => i.to === half)?.bench.includes(p.keepers[1])
  )
    errors.push("Incoming keeper must rest before halftime.");
  if (p.formation === "3-1-2")
    for (const id of p.keepers) {
      if (
        !p.goalieFieldUnavailable?.includes(id) &&
        Math.round(((t.total[id] || 0) - (t.goal[id] || 0)) * 60) < 180
      )
        errors.push(
          "Each goalkeeper must receive at least three field minutes.",
        );
    }
  if (p.keeperFieldPolicy === "equal") {
    const field = p.keepers.map((id) =>
      Math.round(((t.total[id] || 0) - (t.goal[id] || 0)) * 60),
    );
    if (field[0] !== field[1])
      errors.push(
        "Both goalkeepers must receive equal field time and total playing time.",
      );
  }
  if (p.policy === "equal-time-v2") {
    const field = attendance
      .filter((id) => !p.keepers.includes(id))
      .map((id) => Math.round((t.total[id] || 0) * 60));
    if (new Set(field).size !== 1)
      errors.push("Non-goalkeeper playing minutes must be equal.");
  }
  return errors;
}
export function recordGame(g: Game, roster: Player[], completed = false): Game {
  if (!g.plan || outdated(g, roster))
    throw Error("Regenerate the outdated plan before recording.");
  const p = g.plan,
    t = totals(p);
  return {
    ...g,
    finalized: { plan: structuredClone(p), date: g.date, opponent: g.opponent },
    record: {
      formation: p.formation ?? "2-1-3",
      durationMinutes: p.durationMinutes ?? 45,
      attendance: [...g.attendance],
      starters: [...p.intervals[0].lineup],
      roles: Object.fromEntries(
        p.intervals[0].lineup.map((id, i) => [id, planRoles(p)[i]]),
      ),
      completed,
      minutes: t.total,
      gkMinutes: t.goal,
    },
  };
}
export function clock(m: number) {
  const seconds = Math.round(m * 60);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function planDuration(p: Plan) {
  return p.durationMinutes ?? 45;
}
export function recordDuration(r: NonNullable<Game["record"]>) {
  return r.durationMinutes ?? 45;
}
