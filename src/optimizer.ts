import loadHighs from "highs";
import type { Highs } from "highs";
import { compactRotation } from "./rotations";
import type { Player, Game } from "./engine";
let solver: Highs | undefined;
const cache = new Map<
  string,
  { seconds: number; field: number[]; keeper: number }[]
>();
export async function initializeScheduler() {
  if (!solver) {
    const wasm = new URL(
      "../node_modules/highs/build/highs.wasm",
      import.meta.url,
    );
    solver = await loadHighs({
      locateFile: () =>
        typeof location === "undefined" ? wasm.pathname : wasm.href,
    });
  }
}
const half = 1260;
export function equalRotation(
  inputPlayers: Player[],
  keepers: [string, string],
  game: Game,
  seed: number,
  starterCosts: Record<string, number>,
): {
  intervals: { seconds: number; field: string[]; gk: string }[];
  limited: boolean;
} {
  const players = [
    ...inputPlayers
      .filter((p) => !keepers.includes(p.id))
      .sort((a, b) => (starterCosts[a.id] || 0) - (starterCosts[b.id] || 0)),
    ...keepers.map((id) => inputPlayers.find((p) => p.id === id)!),
  ];
  const compact = compactRotation(players.length);
  if (
    compact &&
    players.every((p) =>
      ["D", "M", "F"].every((r) => p.positions.includes(r as "D" | "M" | "F")),
    ) &&
    Object.values(game.locks).every((id) => !id)
  )
    return {
      intervals: compact.map((i) => ({
        seconds: i.seconds,
        field: i.field.map((p) => players[p].id),
        gk: keepers[i.keeper],
      })),
      limited: false,
    };
  if (!solver) throw Error("Scheduler initialization required");
  const cacheKey = JSON.stringify([
    players.map((p) => p.positions.slice().sort()),
    Object.entries(game.locks)
      .filter(([, id]) => id)
      .map(([r, id]) => [r, players.findIndex((p) => p.id === id)]),
  ]);
  const cached = cache.get(cacheKey);
  if (cached)
    return {
      intervals: cached.map((i) => ({
        seconds: i.seconds,
        field: i.field.map((p) => players[p].id),
        gk: keepers[i.keeper],
      })),
      limited: false,
    };
  const regular = players.filter((p) => !keepers.includes(p.id));
  let limited = false;
  for (let count = 2; count <= 10; count++) {
    let best:
      | {
          intervals: { seconds: number; field: string[]; gk: string }[];
          cost: number;
          model: string;
          values: Record<string, number>;
          first: number;
        }
      | undefined;
    const splits = Array.from({ length: count - 1 }, (_, i) => i + 1).sort(
      (a, b) => Math.abs(a - count / 2) - Math.abs(b - count / 2),
    );
    for (const first of splits) {
      // One-interval halves are useful for very small or exactly fourteen-player rosters.
      if (count > 4 && (first === 1 || first === count - 1)) continue;
      const constraints: string[] = [],
        bounds: string[] = [],
        binary: string[] = [],
        integer: string[] = ["equal"];
      const objective: string[] = [];
      const x = (i: number, p: number) => `x_${i}_${p}`,
        z = (i: number, p: number) => `z_${i}_${p}`,
        d = (i: number) => `d_${i}`;
      const join = (items: string[]) =>
        items.length ? items.join(" + ") : "0 equal";
      const row = (expr: string, op: string, rhs: number) =>
        constraints.push(`c${constraints.length}: ${expr} ${op} ${rhs}`);
      const own = (i: number, p: number) =>
        players[p].id === keepers[i < first ? 0 : 1] ? 1 : 0;
      row(join(Array.from({ length: first }, (_, i) => d(i))), "=", half);
      row(
        join(Array.from({ length: count - first }, (_, i) => d(i + first))),
        "=",
        half,
      );
      bounds.push("1 <= equal <= 2520");
      for (let i = 0; i < count; i++) {
        bounds.push(`180 <= ${d(i)} <= ${half}`);
        integer.push(d(i));
        row(join(players.map((_, p) => x(i, p))), "=", 6);
        for (let p = 0; p < players.length; p++) {
          binary.push(x(i, p));
          bounds.push(`0 <= ${z(i, p)} <= ${half}`);
          row(`${z(i, p)} - ${half} ${x(i, p)}`, "<=", 0);
          row(`${z(i, p)} - ${d(i)}`, "<=", 0);
          row(`${z(i, p)} - ${d(i)} - ${half} ${x(i, p)}`, ">=", -half);
          if (
            own(i, p) ||
            (players.length > 7 &&
              i === first - 1 &&
              players[p].id === keepers[1]) ||
            !players[p].positions.length
          )
            row(x(i, p), "=", 0);
          if (i === 0) objective.push(`${(p * 0.0001).toFixed(6)} ${x(i, p)}`);
          if (i > 0) {
            const u = `u_${i}_${p}`;
            bounds.push(`0 <= ${u} <= 1`);
            row(
              `${u} - ${x(i, p)} + ${x(i - 1, p)}`,
              ">=",
              own(i, p) - own(i - 1, p),
            );
            objective.push(`1000 ${u}`);
          }
        }
        // Hall's matching conditions enforce the 2D / 1M / 3F formation.
        const locked =
          i === 0
            ? Object.entries(game.locks).filter(
                ([r, id]) => Number(r) > 0 && !!id,
              )
            : [];
        const roleAt = ["GK", "D", "D", "M", "F", "F", "F"];
        for (const [r, id] of locked) {
          const p = players.findIndex((p) => p.id === id);
          if (
            p < 0 ||
            !players[p].positions.includes(roleAt[Number(r)] as "D" | "M" | "F")
          )
            return { intervals: [], limited };
          row(x(i, p), "=", 1);
        }
        if (new Set(locked.map(([, id]) => id)).size !== locked.length)
          return { intervals: [], limited };
        for (let mask = 1; mask < 8; mask++) {
          const rs = (["D", "M", "F"] as const).filter(
            (_, r) => mask & (1 << r),
          );
          const demand = roleAt
            .slice(1)
            .filter(
              (r, j) =>
                rs.includes(r as "D" | "M" | "F") &&
                !locked.some(([slot]) => Number(slot) === j + 1),
            ).length;
          const candidates = players.flatMap((player, p) =>
            !locked.some(([, id]) => id === player.id) &&
            player.positions.some((r) => rs.includes(r))
              ? [x(i, p)]
              : [],
          );
          row(join(candidates), ">=", demand);
        }
      }
      const groups = new Map<string, number[]>();
      for (let p = 0; p < players.length; p++)
        if (
          !keepers.includes(players[p].id) &&
          !Object.values(game.locks).includes(players[p].id)
        ) {
          const key = players[p].positions.slice().sort().join();
          groups.set(key, [...(groups.get(key) || []), p]);
        }
      for (const group of groups.values())
        for (let k = 1; k < group.length; k++) {
          const a = group[k - 1],
            b = group[k];
          row(
            Array.from(
              { length: count },
              (_, i) =>
                `${2 ** (count - i - 1)} ${x(i, a)} - ${2 ** (count - i - 1)} ${x(i, b)}`,
            ).join(" + "),
            ">=",
            0,
          );
        }
      for (let p = 0; p < players.length; p++) {
        const sum = join(Array.from({ length: count }, (_, i) => z(i, p)));
        if (regular.some((r) => r.id === players[p].id))
          row(`${sum} - equal`, "=", 0);
        else {
          row(sum, "<=", players.length === 7 ? 1260 : 840);
          objective.push(`-0.1 ${sum.replaceAll(" + ", " - 0.1 ")}`);
        }
      }
      const model = `Minimize\n obj: ${objective.join(" + ").replaceAll("+ -", "- ")}\nSubject To\n${constraints.join("\n")}\nBounds\n${bounds.join("\n")}\nGenerals\n${integer.join(" ")}\nBinary\n${binary.join(" ")}\nEnd`;
      const result = solver.solve(model, {
        output_flag: false,
        time_limit: 1.5,
        mip_rel_gap: 0,
        random_seed: 0,
        mip_max_nodes: 100,
      });
      if (result.Status !== "Optimal" && result.Status !== "Infeasible")
        limited = true;
      if (!result.Columns || !Number.isFinite(result.ObjectiveValue)) continue;
      const value = (name: string) => {
        const c = result.Columns[name];
        return c && "Primal" in c ? c.Primal : 0;
      };
      const intervals = Array.from({ length: count }, (_, i) => ({
        seconds: Math.round(value(d(i))),
        field: players.filter((_, p) => value(x(i, p)) > 0.5).map((p) => p.id),
        gk: keepers[i < first ? 0 : 1],
      }));
      if (intervals.some((i) => i.seconds < 180 || i.field.length !== 6))
        continue;
      if (!best || result.ObjectiveValue < best.cost)
        best = {
          intervals,
          cost: result.ObjectiveValue,
          model,
          first,
          values: Object.fromEntries(
            Object.keys(result.Columns).map((name) => [name, value(name)]),
          ),
        };
    }
    if (best) {
      // Warm-start a reward pass so a slower optimization can never discard a shorter valid rotation.
      const model = solver.createModel({ format: "lp", data: best.model });
      try {
        const cols = model.getLp().numCols;
        const values = Array.from(
          { length: cols },
          (_, i) => best!.values[model.getColName(i)] || 0,
        );
        for (let i = 0; i < cols; i++) {
          const name = model.getColName(i);
          let cost = 0;
          if (name.startsWith("z_")) {
            const p = Number(name.split("_")[2]);
            if (keepers.includes(players[p].id)) cost = -100;
          }
          if (name.startsWith("u_")) cost = 1;
          model.changeColCost(i, cost);
        }
        model.options.set({
          output_flag: false,
          time_limit: 1,
          mip_max_nodes: 100,
          random_seed: 0,
        });
        model.setSolution({ colValue: values });
        model.run();
        const solution = model.getSolution();
        const value = (name: string) =>
          solution.colValue[model.getColByName(name)];
        if (model.info.get("primal_solution_status") === 2)
          best.intervals = Array.from({ length: count }, (_, i) => ({
            seconds: Math.round(value(`d_${i}`)),
            field: players
              .filter((_, p) => value(`x_${i}_${p}`) > 0.5)
              .map((p) => p.id),
            gk: keepers[i < best!.first ? 0 : 1],
          }));
      } finally {
        model.dispose();
      }
      cache.set(
        cacheKey,
        best.intervals.map((i) => ({
          seconds: i.seconds,
          field: i.field.map((id) => players.findIndex((p) => p.id === id)),
          keeper: i.gk === keepers[0] ? 0 : 1,
        })),
      );
      return { intervals: best.intervals, limited };
    }
  }
  return { intervals: [], limited };
}
