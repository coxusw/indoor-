import {
  clock,
  planDuration,
  planRoles,
  totals,
  transitions,
  type Game,
  type Plan,
} from "./engine";
function fieldTimeSummary(p: Plan, t: ReturnType<typeof totals>) {
  const seconds = Object.keys(t.total)
    .filter((id) => !p.keepers.includes(id))
    .map((id) => Math.round(t.total[id] * 60));
  if (!seconds.length) return "Field-player times unavailable.";
  const min = Math.min(...seconds),
    max = Math.max(...seconds);
  if (min === max) return `Equal non-goalkeeper time: ${clock(min / 60)} each.`;
  const label =
    p.formation === "3-1-2" || p.policy === "near-even-v3"
      ? "Near-even non-goalkeeper time"
      : "Historical plan: field-player time";
  return `${label}: ${clock(min / 60)}–${clock(max / 60)} (${clock((max - min) / 60)} gap).`;
}
export function flyerText(g: Game, p: Plan) {
  const name = (id: string) => p.names[id];
  const t = totals(p);
  const slotRoles = planRoles(p);
  return [
    `TOUCHLINE • ${g.date} • ${g.opponent || "Indoor soccer"} • Version ${p.version} • Seed ${p.seed}`,
    `STARTING SEVEN: ${p.intervals[0].lineup.map((id, r) => `${slotRoles[r]}: ${name(id)}`).join("; ")}`,
    `Goalkeepers: 1H ${name(p.keepers[0])}; 2H ${name(p.keepers[1])}`,
    ...p.intervals.map(
      (i) =>
        `${clock(i.from)}–${clock(i.to)} | ${i.lineup.map((id, r) => `${slotRoles[r]} ${name(id)}`).join("; ")} | BENCH: ${i.bench.map(name).join(", ") || "None"}`,
    ),
    ...transitions(p).map(
      (e) =>
        `${clock(e.clock)} OUT: ${e.out.map(name).join(", ") || "None"} | IN: ${e.in.map(name).join(", ") || "None"} | ${e.moves.map((m) => `${name(m.id)} ${m.from} → ${m.to}`).join("; ")}`,
    ),
    ...Object.keys(t.total).map(
      (id) =>
        `${name(id)}: total ${clock(t.total[id])}; field ${clock(t.total[id] - t.goal[id])}; goal ${clock(t.goal[id])}`,
    ),
    fieldTimeSummary(p, t),
    `${transitions(p).length} substitution event${transitions(p).length === 1 ? "" : "s"}, including halftime.`,
    "Non-goalkeeper playing time is balanced as closely as possible, with fewer substitution events.",
    p.formation === "3-1-2"
      ? "Both goalkeepers are scheduled for field time as well as their half in goal when field eligibility allows. The field-time reward targets 14:00, with at least 3:00 where feasible."
      : "Goalkeepers may receive extra field time when it fits the recorded rotation.",
    ...p.warnings,
  ].join("\n");
}
export default function Flyer({
  game: g,
  plan: p,
}: {
  game: Game;
  plan: Plan;
}) {
  const name = (id: string) => p.names[id],
    t = totals(p);
  const slotRoles = planRoles(p);
  const pitchRows =
    p.formation === "3-1-2"
      ? [[5, 6], [4], [1, 2, 3], [0]]
      : [[4, 5, 6], [3], [1, 2], [0]];
  return (
    <article
      className={
        Object.keys(p.names).length > 12 ? "flyer flyer-large" : "flyer"
      }
      id="coaching-flyer"
    >
      <header className="flyer-head">
        <div>
          <div className="eyebrow">TOUCHLINE / MATCHDAY PLAN</div>
          <h1>{g.opponent || "Let’s play."}</h1>
          <p>
            {g.date} · {Object.keys(p.names).length} attending ·{" "}
            {planDuration(p)} minutes · 7v7 · {p.formation ?? "2-1-3"}
          </p>
        </div>
        <div className="version">
          VERSION {p.version}
          <small>
            {g.id.slice(0, 8)}
            <br />
            Seed {p.seed}
          </small>
        </div>
      </header>
      <div className="keeper-strip">
        <span>
          <b>1ST HALF GK</b> {name(p.keepers[0])}
        </span>
        <span>
          <b>2ND HALF GK</b> {name(p.keepers[1])}
        </span>
      </div>
      <section>
        <div className="section-label">
          {clock(planDuration(p))} / STARTING SEVEN
        </div>
        <div className="pitch">
          <div className="pitch-circle" />
          {pitchRows.map((row, k) => (
            <div className="pitch-row" key={k}>
              {row.map((r) => (
                <div className="player-chip" key={r}>
                  <b>{slotRoles[r]}</b>
                  <span>{name(p.intervals[0].lineup[r])}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
        <p className="bench-line">
          <b>Starting bench:</b>{" "}
          {p.intervals[0].bench.map(name).join(" · ") ||
            "No bench — all seven play"}
        </p>
      </section>
      <section>
        <div className="section-label">COUNTDOWN / SUBSTITUTION CALLS</div>
        <div className="sub-grid">
          {transitions(p).map((e) => (
            <div className="sub-call" key={e.clock}>
              <strong>
                {clock(e.clock)}
                {e.clock === planDuration(p) / 2 && <small>HALFTIME</small>}
              </strong>
              <div>
                <p>
                  <b className="out">OUT</b>{" "}
                  {e.out.map(name).join(", ") || "No players leave"}
                </p>
                <p>
                  <b className="in">IN</b>{" "}
                  {e.in.map(name).join(", ") || "No players enter"}
                </p>
                {e.moves.length > 0 && (
                  <p className="moves">
                    {e.moves
                      .map((m) => `${name(m.id)}: ${m.from} → ${m.to}`)
                      .join(" · ")}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
      <section className="interval-section">
        <div className="section-label">EVERY SHIFT / ACTIVE LINEUP + BENCH</div>
        {p.intervals.map((i) => (
          <div className="interval" key={i.from}>
            <b>
              {clock(i.from)} – {clock(i.to)}
            </b>
            <div>
              <p>
                {["GK", "D", "M", "F"].map((role) => (
                  <span key={role}>
                    <strong>{role}</strong>{" "}
                    {i.lineup
                      .filter((_, r) => slotRoles[r] === role)
                      .map(name)
                      .join(", ")}{" "}
                  </span>
                ))}
              </p>
              <p className="muted">
                <b>Bench</b> {i.bench.map(name).join(", ") || "None"}
              </p>
            </div>
          </div>
        ))}
      </section>
      <section>
        <div className="section-label">MINUTES / EVERY PLAYER COUNTS</div>
        <p className="bonus">
          <b>{fieldTimeSummary(p, t)}</b> {transitions(p).length} substitution
          event
          {transitions(p).length === 1 ? "" : "s"}, including halftime.
          Goalkeeper field time is shown separately below.
        </p>
        <div className="minutes-grid">
          {Object.keys(t.total).map((id) => (
            <div key={id}>
              <span>{name(id)}</span>
              <b>{clock(t.total[id])}</b>
              <small>
                Field {clock(t.total[id] - t.goal[id])} · GK {clock(t.goal[id])}
              </small>
            </div>
          ))}
        </div>
        <p className="bonus">
          Non-goalkeeper playing time is balanced as closely as possible, with
          fewer substitution events.{" "}
          {p.formation === "3-1-2"
            ? "Both goalkeepers get field time when eligibility allows: at least 3:00 where feasible, with 14:00 as the reward target."
            : "Goalkeepers may receive extra field time when it fits this recorded rotation."}{" "}
          Actual field and goalkeeper minutes are shown above.
        </p>
        {p.warnings.map((w) => (
          <p className="warning" key={w}>
            {w}
          </p>
        ))}
      </section>
      <footer>
        {clock(planDuration(p))} kickoff → {clock(planDuration(p) / 2)} halftime
        → 0:00 full time · Generated {new Date(p.generatedAt).toLocaleString()}
        <br />
        Use the latest version. Draft plans do not count toward season
        statistics.
      </footer>
    </article>
  );
}
