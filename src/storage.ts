import { initialState, validate, recordDuration, type State } from "./engine";
export const key = "touchline-season-v1";
export function parseBackup(text: string): State {
  const s = JSON.parse(text);
  if (s?.schema !== 1 || !Array.isArray(s.roster) || !Array.isArray(s.games))
    throw Error("This is not a Touchline season backup.");
  const ids = new Set();
  for (const p of s.roster) {
    if (
      typeof p.id !== "string" ||
      ids.has(p.id) ||
      typeof p.name !== "string" ||
      typeof p.willing !== "boolean" ||
      typeof p.active !== "boolean" ||
      !Number.isFinite(p.priority) ||
      !Array.isArray(p.positions) ||
      !p.positions.every((r: string) => ["D", "M", "F"].includes(r))
    )
      throw Error("Invalid roster in backup.");
    ids.add(p.id);
  }
  const games = new Set();
  for (const g of s.games) {
    if (
      typeof g.id !== "string" ||
      games.has(g.id) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(g.date) ||
      typeof g.opponent !== "string" ||
      !Array.isArray(g.attendance) ||
      new Set(g.attendance).size !== g.attendance.length ||
      g.attendance.some((id: string) => !ids.has(id)) ||
      !Array.isArray(g.keepers) ||
      g.keepers.length !== 2 ||
      typeof g.override !== "boolean" ||
      typeof g.orderLocked !== "boolean" ||
      !g.locks ||
      typeof g.locks !== "object" ||
      !Number.isInteger(g.version)
    )
      throw Error("Invalid game in backup.");
    games.add(g.id);
    if (g.formation === undefined || g.formation === "2-1-3") {
      const remap: Record<string, number> = {
        "0": 0,
        "1": 1,
        "2": 2,
        "3": 4,
        "4": 5,
        "5": 6,
      };
      if (Object.values(g.locks).some(Boolean)) {
        g.locks = Object.fromEntries(
          Object.entries(g.locks)
            .filter(([r, id]) => !!id && remap[r] !== undefined)
            .map(([r, id]) => [remap[r], id]),
        );
        g.lockMigrationWarning =
          "Kickoff locks were updated for the 3-defender, 1-midfielder, 2-forward formation. Any former third-forward lock was cleared. Review the current kickoff locks.";
      }
      g.formation = "3-1-2";
    }
    for (const formation of [
      g.formation,
      g.plan?.formation,
      g.record?.formation,
      g.finalized?.plan?.formation,
    ])
      if (formation !== undefined && !["3-1-2", "2-1-3"].includes(formation))
        throw Error("Invalid saved formation.");
    if (
      g.record?.durationMinutes !== undefined &&
      ![42, 45].includes(g.record.durationMinutes)
    )
      throw Error("Invalid recorded duration.");
    if (
      g.plan?.durationMinutes !== undefined &&
      ![42, 45].includes(g.plan.durationMinutes)
    )
      throw Error("Invalid plan duration.");
    if (g.plan) {
      if (
        !Array.isArray(g.plan.intervals) ||
        !g.plan.names ||
        validate(g.plan, Object.keys(g.plan.names)).length
      )
        throw Error("Invalid saved schedule.");
    }
    if (g.record) {
      const r = g.record;
      if (
        !Array.isArray(r.attendance) ||
        new Set(r.attendance).size !== r.attendance.length ||
        r.attendance.some((id: string) => !ids.has(id)) ||
        !Array.isArray(r.starters) ||
        r.starters.length !== 7 ||
        new Set(r.starters).size !== 7 ||
        r.starters.some((id: string) => !r.attendance.includes(id)) ||
        !r.roles ||
        !r.minutes ||
        !r.gkMinutes ||
        typeof r.completed !== "boolean" ||
        r.starters.some(
          (id: string) => !["GK", "D", "M", "F"].includes(r.roles[id]),
        )
      )
        throw Error("Invalid recorded results.");
      for (const map of [r.minutes, r.gkMinutes])
        if (
          Object.values(map).some(
            (v) =>
              typeof v !== "number" ||
              !Number.isFinite(v) ||
              v < 0 ||
              v > recordDuration(r),
          )
        )
          throw Error("Invalid recorded minutes.");
    }
  }
  return s as State;
}
export function load() {
  const saved = localStorage.getItem(key);
  return saved ? parseBackup(saved) : initialState();
}
