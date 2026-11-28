import { compactRotation } from "./rotations";
import type { Player, Game } from "./engine";

export interface RotationShift {
  seconds: number;
  field: string[];
  gk: string;
  lineup?: string[];
}
// Kept for old callers; generation no longer needs a downloaded solver or WASM.
export async function initializeScheduler() {}
const roles = ["D", "D", "D", "M", "F", "F"] as const;
const half = 1260;
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Exact minimum-cost matching for the six field slots, with optional kickoff locks.
// A 64-state assignment DP guarantees a lineup whenever the eligible pool can fill it.
function assign(
  players: Player[],
  gk: string,
  locks: Record<number, string>,
  cost: (p: Player, r: number) => number,
): string[] | null {
  const used = new Set([gk]);
  const fixed: string[] = Array(6).fill("");
  let mask = 0;
  for (const [slot, id] of Object.entries(locks)) {
    if (!id || Number(slot) === 0) continue;
    const r = Number(slot) - 1,
      p = players.find((p) => p.id === id);
    if (
      r < 0 ||
      r >= 6 ||
      !p ||
      used.has(id) ||
      !p.positions.includes(roles[r])
    )
      return null;
    used.add(id);
    fixed[r] = id;
    mask |= 1 << r;
  }
  let dp: Array<{ cost: number; line: string[] } | undefined> = Array(64);
  dp[mask] = { cost: 0, line: fixed };
  for (const p of players) {
    if (used.has(p.id)) continue;
    const next = dp.slice();
    for (let m = 0; m < 64; m++)
      if (dp[m])
        for (let r = 0; r < 6; r++)
          if (!(m & (1 << r)) && p.positions.includes(roles[r])) {
            const nm = m | (1 << r),
              value = dp[m]!.cost + cost(p, r + 1);
            if (!next[nm] || value < next[nm]!.cost) {
              const line = [...dp[m]!.line];
              line[r] = p.id;
              next[nm] = { cost: value, line };
            }
          }
    dp = next;
  }
  return dp[63] ? [gk, ...dp[63]!.line] : null;
}
function validateLocks(
  players: Player[],
  gk: string,
  locks: Record<number, string>,
) {
  const selected = new Set<string>();
  for (const [slot, id] of Object.entries(locks)) {
    if (!id || Number(slot) === 0) continue;
    const p = players.find((p) => p.id === id),
      r = Number(slot) - 1;
    if (!p)
      throw Error(
        "A kickoff lock refers to an absent or removed player. Clear that lock or mark the player attending.",
      );
    if (id === gk || selected.has(id))
      throw Error(
        "A player is locked into more than one kickoff position. Clear the conflicting lock.",
      );
    if (r < 0 || r >= 6 || !p.positions.includes(roles[r]))
      throw Error(
        "A kickoff lock conflicts with eligible field positions. Update the position or clear that lock.",
      );
    selected.add(id);
  }
}
function assignWithKeeper(
  players: Player[],
  gk: string,
  locks: Record<number, string>,
  cost: (p: Player, r: number) => number,
  keeper?: string,
) {
  if (!keeper || Object.values(locks).includes(keeper))
    return assign(players, gk, locks, cost);
  let best: string[] | null = null,
    bestCost = Infinity;
  for (let r = 1; r <= 6; r++) {
    if (locks[r] && locks[r] !== keeper) continue;
    const line = assign(players, gk, { ...locks, [r]: keeper }, cost);
    if (line) {
      const value = line.slice(1).reduce(
        (sum, id, i) =>
          sum +
          cost(
            players.find((p) => p.id === id)!,
            i + 1,
          ),
        0,
      );
      if (value < bestCost) {
        bestCost = value;
        best = line;
      }
    }
  }
  return best;
}
export function balancedRotation(
  inputPlayers: Player[],
  keepers: [string, string],
  game: Game,
  seed: number,
  starterCosts: Record<string, number>,
): {
  intervals: RotationShift[];
  limited: boolean;
  keeperRestUnavailable?: boolean;
  goalieFieldUnavailable?: string[];
  keeperFieldPolicy: "equal" | "eligibility-exception";
} {
  const rand = rng(seed ^ 0x123ab),
    regular = inputPlayers.filter((p) => !keepers.includes(p.id));
  validateLocks(inputPlayers, keepers[0], game.locks);
  const locked = new Set(
    Object.entries(game.locks)
      .filter(([r, id]) => Number(r) > 0 && id)
      .map(([, id]) => id),
  );
  const players = [
    ...regular.sort(
      (a, b) =>
        Number(locked.has(b.id)) - Number(locked.has(a.id)) ||
        (starterCosts[a.id] || 0) - (starterCosts[b.id] || 0),
    ),
    ...keepers.map((id) => inputPlayers.find((p) => p.id === id)!),
  ];
  for (const gk of keepers)
    if (!assign(players, gk, {}, () => 0))
      throw Error(
        "Position eligibility cannot fill 3 defenders, 1 midfielder and 2 forwards in both halves. Broaden eligible positions before generating.",
      );
  const restUnavailable =
    players.length > 7 &&
    !assign(
      players.filter((p) => p.id !== keepers[1]),
      keepers[0],
      {},
      () => 0,
    );
  const goalieFieldUnavailable = keepers.filter(
    (id, i) => !assignWithKeeper(players, keepers[1 - i], {}, () => 0, id),
  );
  const keeperFieldPolicy = goalieFieldUnavailable.length
    ? "eligibility-exception"
    : "equal";
  const compact = compactRotation(players.length);
  // Flexible-position locks can be satisfied by mapping locked starters onto the
  // starting patterns, instead of making the whole game depend on exact equality.
  if (
    compact &&
    players.every((p) => roles.every((r) => p.positions.includes(r)))
  ) {
    const shifts = compact.map((i) => ({
      seconds: i.seconds,
      field: i.field.map((p) => players[p].id),
      gk: keepers[i.keeper],
    }));
    const keeperSeconds = keepers.map((id) =>
      shifts
        .filter((s) => s.field.includes(id))
        .reduce((sum, s) => sum + s.seconds, 0),
    );
    if (
      keeperSeconds[0] === keeperSeconds[1] &&
      keepers.every(
        (id) =>
          goalieFieldUnavailable.includes(id) ||
          shifts
            .filter((s) => s.field.includes(id))
            .reduce((sum, s) => sum + s.seconds, 0) >= 180,
      ) &&
      assign(
        players.filter((p) => shifts[0].field.includes(p.id)),
        keepers[0],
        game.locks,
        () => 0,
      )
    )
      return {
        intervals: shifts,
        limited: false,
        goalieFieldUnavailable,
        keeperFieldPolicy,
      };
  }
  const patterns: Array<{
    lengths: number[];
    first: number;
    field: boolean[];
  }> = [];
  const add = (left: number[], lf: boolean[], right: number[], rf: boolean[]) =>
    patterns.push({
      lengths: [...left, ...right],
      first: left.length,
      field: [...lf, ...rf],
    });
  if (restUnavailable || players.length === 7) {
    for (const count of [1, 2, 3, 4])
      add(
        Array(count).fill(half / count),
        Array(count).fill(true),
        Array(count).fill(half / count),
        Array(count).fill(true),
      );
  } else {
    if (compact) {
      const seconds = [0, 0];
      compact.forEach((i) => {
        if (i.field.includes(players.length - 2)) seconds[0] += i.seconds;
        if (i.field.includes(players.length - 1)) seconds[1] += i.seconds;
      });
      if (seconds[0] === seconds[1] && seconds[0] >= 180)
        patterns.push({
          lengths: compact.map((i) => i.seconds),
          first: compact.filter((i) => i.keeper === 0).length,
          field: compact.map((i) =>
            i.field.includes(players.length - 1 - i.keeper),
          ),
        });
    }
    const fieldBudgets = [840];
    if (compact) {
      const seconds = compact.reduce(
        (sum, i) =>
          sum + (i.field.includes(players.length - 2) ? i.seconds : 0),
        0,
      );
      if (seconds >= 180 && seconds <= 1080 && seconds !== 840)
        fieldBudgets.push(seconds);
    }
    for (const budget of fieldBudgets)
      for (const [a, b] of [
        [1, 1],
        [2, 1],
        [1, 2],
        [2, 2],
        [3, 3],
      ]) {
        if (budget / a < 180 || budget / b < 180) continue;
        add(
          [...Array(a).fill(budget / a), half - budget],
          [...Array(a).fill(true), false],
          [half - budget, ...Array(b).fill(budget / b)],
          [false, ...Array(b).fill(true)],
        );
        // A short kickoff bench spell also supports six locked field starters.
        if (half - budget >= 360)
          add(
            [180, ...Array(a).fill(budget / a), half - budget - 180],
            [false, ...Array(a).fill(true), false],
            [half - budget, ...Array(b).fill(budget / b)],
            [false, ...Array(b).fill(true)],
          );
      }
  }
  let best: RotationShift[] | undefined,
    bestScore = Infinity;
  const ids = players.map((p) => p.id),
    regularIds = regular.map((p) => p.id);
  function score(shifts: RotationShift[]) {
    const played = Object.fromEntries(ids.map((id) => [id, 0])),
      field = { ...played };
    let swaps = 0,
      changes = 0,
      events = 0,
      benchPenalty = 0;
    const bench = { ...played };
    for (let i = 0; i < shifts.length; i++) {
      const s = shifts[i],
        on = s.lineup!;
      for (const id of ids) {
        if (on.includes(id)) {
          played[id] += s.seconds;
          bench[id] = 0;
        } else {
          bench[id] += s.seconds;
          benchPenalty += Math.max(0, bench[id] - half) / 60;
        }
      }
      for (const id of s.field) field[id] += s.seconds;
      if (i) {
        const prev = shifts[i - 1].lineup!;
        const incoming = on.filter((id) => !prev.includes(id)).length;
        swaps += incoming;
        changes += on.filter(
          (id, r) => prev.includes(id) && prev[r] !== id,
        ).length;
        if (on.some((id, r) => prev[r] !== id)) events++;
      }
    }
    const times = regularIds.map((id) => played[id] / 60),
      mean = times.reduce((a, b) => a + b, 0) / times.length;
    const spread = Math.max(...times) - Math.min(...times),
      variance = times.reduce((sum, m) => sum + (m - mean) ** 2, 0);
    // Fairness dominates event count; bonuses are a preference, never a field-time cap.
    return (
      spread * 10000 +
      variance * 30 +
      events * 4 +
      swaps * 0.3 +
      changes * 0.05 +
      benchPenalty * 0.1 +
      keepers.reduce((sum, id) => sum + Math.abs(field[id] / 60 - 14), 0) * 0.01
    );
  }
  function clone(s: RotationShift[]) {
    return s.map((i) => ({
      ...i,
      field: [...i.field],
      lineup: [...i.lineup!],
    }));
  }
  function improveDurations(shifts: RotationShift[], first: number) {
    for (let a = 0; a < shifts.length; a++)
      for (let b = a + 1; b < shifts.length; b++) {
        if (a < first !== b < first) continue;
        // Preserve each keeper's fixed field-time budget while refining durations.
        if (
          keepers.some(
            (id) =>
              shifts[a].field.includes(id) !== shifts[b].field.includes(id),
          )
        )
          continue;
        const da = shifts[a].seconds,
          db = shifts[b].seconds;
        let low = 180 - da,
          high = db - 180;
        if (low > high) continue;
        const value = (delta: number) => {
          shifts[a].seconds = da + delta;
          shifts[b].seconds = db - delta;
          return score(shifts);
        };
        while (low < high) {
          const mid = Math.floor((low + high) / 2);
          if (value(mid) <= value(mid + 1)) high = mid;
          else low = mid + 1;
        }
        value(low);
      }
  }
  for (const pattern of patterns) {
    const { first } = pattern;
    const required = pattern.field.map((on, i) =>
      on && !goalieFieldUnavailable.includes(keepers[i < first ? 1 : 0])
        ? keepers[i < first ? 1 : 0]
        : undefined,
    );
    for (let restart = 0; restart < 6; restart++) {
      const shifts: RotationShift[] = [],
        played = Object.fromEntries(ids.map((id) => [id, 0]));
      let feasible = true;
      for (let i = 0; i < pattern.lengths.length; i++) {
        const seconds = Math.round(pattern.lengths[i]),
          gk = keepers[i < first ? 0 : 1];
        const offKeeper = keepers[i < first ? 1 : 0];
        const pool = players.filter(
          (p) => p.id !== offKeeper || required[i] === offKeeper,
        );
        const noise = Object.fromEntries(ids.map((id) => [id, rand() * 0.3]));
        const previous = shifts.at(-1)?.lineup;
        const line = assignWithKeeper(
          pool,
          gk,
          i === 0 ? game.locks : {},
          (p, r) => {
            const minutes = played[p.id] / 60;
            return (
              (keepers.includes(p.id) ? minutes - 14 : minutes) +
              (previous?.[r] === p.id ? -0.2 : 0) +
              (i === 0 ? (starterCosts[p.id] || 0) * 20 : 0) +
              noise[p.id]
            );
          },
          required[i],
        );
        if (!line) {
          feasible = false;
          break;
        }
        for (const id of line) played[id] += seconds;
        shifts.push({ seconds, gk, lineup: line, field: line.slice(1) });
      }
      if (!feasible) continue;
      let current = score(shifts);
      if (current < bestScore) {
        bestScore = current;
        best = clone(shifts);
      }
      for (let step = 0; step < 1200; step++) {
        const i = Math.floor(rand() * shifts.length),
          s = shifts[i],
          r = 1 + Math.floor(rand() * 6),
          id = ids[Math.floor(rand() * ids.length)];
        if (
          id === s.gk ||
          (keepers.includes(id) && required[i] !== id) ||
          (players.length > 7 &&
            !restUnavailable &&
            i === first - 1 &&
            id === keepers[1])
        )
          continue;
        const old = [...s.lineup!],
          other = old.indexOf(id);
        if (other === r) continue;
        const next = [...old];
        next[r] = id;
        if (other > 0) next[other] = old[r];
        if (required[i] && !next.slice(1).includes(required[i]!)) continue;
        if (
          next
            .slice(1)
            .some(
              (id, r) =>
                !players.find((p) => p.id === id)!.positions.includes(roles[r]),
            )
        )
          continue;
        if (
          i === 0 &&
          Object.entries(game.locks).some(
            ([r, id]) => id && next[Number(r)] !== id,
          )
        )
          continue;
        s.lineup = next;
        s.field = next.slice(1);
        const c = score(shifts),
          temperature = Math.max(0.001, 50 * (1 - step / 1200));
        if (c <= current || rand() < Math.exp((current - c) / temperature))
          current = c;
        else {
          s.lineup = old;
          s.field = old.slice(1);
        }
        if (current < bestScore) {
          bestScore = current;
          best = clone(shifts);
        }
        if (step % 200 === 199) {
          improveDurations(shifts, first);
          current = score(shifts);
          if (current < bestScore) {
            bestScore = current;
            best = clone(shifts);
          }
        }
      }
    }
  }
  if (!best)
    throw Error(
      "The formation and kickoff locks conflict. Check eligible positions or clear a conflicting starter lock.",
    );
  return {
    intervals: best,
    limited: false,
    keeperRestUnavailable: !!restUnavailable,
    goalieFieldUnavailable,
    keeperFieldPolicy,
  };
}
