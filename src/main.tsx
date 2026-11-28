import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  CalendarDays,
  ClipboardList,
  Users,
  ChartNoAxesCombined,
  FolderOpen,
  ArrowRight,
  Shuffle,
  Download,
  Printer,
  Share2,
  ShieldCheck,
  Check,
  Plus,
  ChevronRight,
  Menu,
} from "lucide-react";
import { toPng } from "html-to-image";
import {
  GAME_MINUTES,
  HALF_MINUTES,
  recordDuration,
  type State,
  type Game,
  type Player,
  type Position,
  roles,
  clock,
  newGame,
  generate,
  outdated,
  recordGame,
  stats,
  totals,
  signature,
} from "./engine";
import { load, key, parseBackup } from "./storage";
import Flyer, { flyerText } from "./Flyer";
import "./style.css";
const tabs = [
  "Game Planner",
  "Generated Flyer",
  "Season Tracker",
  "Roster & Goalkeepers",
  "Saved Games",
];
const icons = [
  ClipboardList,
  CalendarDays,
  ChartNoAxesCombined,
  Users,
  FolderOpen,
];
function App() {
  const [startup] = useState(() => {
    try {
      return { state: load(), error: "" };
    } catch {
      return {
        state: null,
        error:
          "Saved data could not be read. Export the recovery file before importing a valid backup. Your stored data has not been overwritten.",
      };
    }
  });
  const [state, setState] = useState<State | null>(startup.state);
  const [tab, setTab] = useState(0),
    [selected, setSelected] = useState(startup.state?.games[0]?.id || ""),
    [message, setMessage] = useState(startup.error),
    [busy, setBusy] = useState(false),
    [menu, setMenu] = useState(false),
    [recordedView, setRecordedView] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);
  const workerRef = useRef<Worker | null>(null);
  useEffect(() => () => workerRef.current?.terminate(), []);
  useEffect(() => {
    if (state)
      try {
        localStorage.setItem(key, JSON.stringify(state));
      } catch {
        setMessage(
          "Storage is full or unavailable. Export a backup now; changes may not survive closing this page.",
        );
      }
  }, [state]);
  const download = (
    content: string,
    name: string,
    type = "application/json",
  ) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  if (!state)
    return (
      <main>
        <h1>Recover your season</h1>
        <p>{startup.error}</p>
        <button
          onClick={() =>
            download(localStorage.getItem(key) || "", "touchline-recovery.json")
          }
        >
          Export recovery file
        </button>
        <input
          type="file"
          accept=".json"
          onChange={async (e) => {
            try {
              setState(parseBackup(await e.target.files![0].text()));
            } catch (err) {
              setMessage(String(err));
            }
          }}
        />
        <p>{message}</p>
      </main>
    );
  const g = state.games.find((x) => x.id === selected) || state.games[0];
  const history = stats(state);
  const updateGame = (patch: Partial<Game>) =>
    setState({
      ...state,
      games: state.games.map((x) => (x.id === g.id ? { ...x, ...patch } : x)),
    });
  const updatePlayer = (id: string, patch: Partial<Player>) =>
    setState({
      ...state,
      roster: state.roster.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    });
  const change = (patch: Partial<Game>) => {
    if (
      g.record &&
      !confirm(
        "This game is recorded. Edit its plan? Existing season results stay unchanged until you explicitly replace the recorded results.",
      )
    )
      return;
    updateGame(patch);
  };
  const generatePlan = () => {
    setBusy(true);
    setMessage("");
    const worker =
      workerRef.current ??
      new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    workerRef.current = worker;
    worker.onmessage = ({ data }) => {
      if (data.error) setMessage(data.error);
      else {
        const p = data.plan;
        setState((current) =>
          current
            ? {
                ...current,
                games: current.games.map((x) =>
                  x.id === g.id ? { ...x, plan: p, version: p.version } : x,
                ),
              }
            : current,
        );
        setRecordedView(false);
        setTab(1);
        setMessage(
          `Version ${p.version} generated. Review minutes before confirming kickoff.`,
        );
      }
      setBusy(false);
    };
    worker.onerror = () => {
      setMessage(
        "The planner could not start. Refresh this page and try again.",
      );
      setBusy(false);
      worker.terminate();
      workerRef.current = null;
    };
    worker.postMessage({
      state,
      game: g,
      seed: crypto.getRandomValues(new Uint32Array(1))[0],
    });
  };
  const confirmRecord = (completed: boolean) => {
    if (
      g.record &&
      !confirm(
        "Replace this game’s recorded attendance, starters and minutes with the current plan? This replaces the existing record; it will not add a second game.",
      )
    )
      return;
    try {
      setState({
        ...state,
        games: state.games.map((x) =>
          x.id === g.id ? recordGame(g, state.roster, completed) : x,
        ),
      });
      setMessage(
        completed
          ? "Game completed. Minutes recorded once."
          : "Kickoff confirmed. Attendance and seven starters recorded once.",
      );
    } catch (e) {
      setMessage((e as Error).message);
    }
  };
  const addGame = () => {
    setRecordedView(false);
    const game = newGame();
    setState({ ...state, games: [...state.games, game] });
    setSelected(game.id);
    setTab(0);
    setMessage(
      "New draft created with no confirmed attendance. Set the date and check who is coming.",
    );
  };
  const png = async () => {
    setBusy(true);
    try {
      const url = await toPng(document.getElementById("coaching-flyer")!, {
        pixelRatio: 2,
        backgroundColor: "#ffffff",
      });
      const a = document.createElement("a");
      a.href = url;
      a.download = `touchline-${g.date}-v${shownPlan!.version}.png`;
      a.click();
    } catch {
      setMessage(
        "PNG export failed in this browser. Print / Save PDF and Download text are available.",
      );
    } finally {
      setBusy(false);
    }
  };
  const share = async () => {
    if (!shownPlan) return;
    try {
      if (navigator.share)
        await navigator.share({
          title: `Match plan ${g.date} v${shownPlan.version}`,
          text: flyerText(flyerGame, shownPlan!),
        });
      else {
        await navigator.clipboard.writeText(flyerText(flyerGame, shownPlan!));
        setMessage("Full coaching plan copied to clipboard.");
      }
    } catch {
      setMessage(
        "Sharing was cancelled or unavailable. Download the plan instead.",
      );
    }
  };
  const shownPlan = recordedView ? g?.finalized?.plan : g?.plan;
  const flyerGame =
    recordedView && g?.finalized
      ? { ...g, date: g.finalized.date, opponent: g.finalized.opponent }
      : g;
  const stale = !recordedView && g && outdated(g, state.roster),
    active = state.roster.filter((p) => p.active),
    attending = g ? active.filter((p) => g.attendance.includes(p.id)) : [];
  return (
    <div className="app">
      <aside className={menu ? "sidebar open" : "sidebar"}>
        <a
          className="brand"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            setTab(0);
          }}
        >
          <span className="brand-icon">⚽</span>
          <span>
            touchline<small>INDOOR COACH</small>
          </span>
        </a>
        <div className="nav-caption">YOUR COACHING SPACE</div>
        <nav>
          {tabs.map((label, i) => {
            const Icon = icons[i];
            return (
              <button
                className={tab === i ? "nav-item active" : "nav-item"}
                key={label}
                onClick={() => {
                  setRecordedView(false);
                  setTab(i);
                  setMenu(false);
                }}
              >
                <Icon size={20} />
                {label}
                {tab === i && <ChevronRight size={16} />}
              </button>
            );
          })}
        </nav>
        <div className="side-note">
          <ShieldCheck size={23} />
          <b>Your team. Your device.</b>
          <p>
            Season records stay in this browser. Export a backup to transfer
            them.
          </p>
          <button
            className="text-button"
            onClick={() =>
              download(JSON.stringify(state, null, 2), "touchline-season.json")
            }
          >
            Export backup <Download size={14} />
          </button>
        </div>
        <div className="season-label">2026 / INDOOR SEASON</div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <button
            className="mobile-menu icon-button"
            aria-label="Open navigation"
            onClick={() => setMenu(!menu)}
          >
            <Menu />
          </button>
          <span>GIRLS’ INDOOR SOCCER</span>
          <span className="local-pill">
            <i /> Saved on this device
          </span>
        </header>
        <main>
          <div className="page-heading">
            <div>
              <div className="eyebrow">
                A LITTLE PLANNING. MORE TIME PLAYING.
              </div>
              <h1>{tabs[tab]}</h1>
              <p>
                {
                  [
                    "Build a fair game plan. Be ready for every shift.",
                    "Your sideline companion, from kickoff to the final whistle.",
                    "Starting opportunities, grounded in actual attendance.",
                    "Know your players. Build their confidence.",
                    "Every match, ready when you are.",
                  ][tab]
                }
              </p>
            </div>
            <button className="secondary" onClick={addGame}>
              <Plus size={18} /> New game
            </button>
          </div>
          {message && (
            <div className="notice" role="status">
              <span>{message}</span>
              <button
                aria-label="Dismiss message"
                onClick={() => setMessage("")}
              >
                ×
              </button>
            </div>
          )}
          {g && (
            <div className="game-context">
              <span>
                <CalendarDays size={17} /> {g.date}{" "}
                <b>{g.opponent || "Indoor match"}</b>
              </span>
              <span className={stale ? "status outdated" : "status"}>
                {stale
                  ? "Outdated · regenerate"
                  : g.record
                    ? g.record.completed
                      ? "Completed"
                      : "Kickoff recorded"
                    : g.plan
                      ? `Draft · v${g.plan.version}`
                      : "Unplanned draft"}
              </span>
            </div>
          )}
          {tab === 0 && g && (
            <>
              <div className="planner-grid">
                <div>
                  <section className="card game-details">
                    <div className="card-title">
                      <span className="step">01</span>
                      <h2>The match</h2>
                    </div>
                    <div className="two-col">
                      <label>
                        Game date
                        <input
                          type="date"
                          value={g.date}
                          onChange={(e) => change({ date: e.target.value })}
                        />
                      </label>
                      <label>
                        Opponent / game name
                        <input
                          placeholder="e.g. Blue Angels"
                          value={g.opponent}
                          onChange={(e) => change({ opponent: e.target.value })}
                        />
                      </label>
                    </div>
                  </section>
                  <section className="card">
                    <div className="card-title">
                      <span className="step">02</span>
                      <div>
                        <h2>Who’s coming?</h2>
                        <p>Check confirmed players. Update anytime.</p>
                      </div>
                      <div className="count-badge">
                        {attending.length}
                        <small> / {active.length}</small>
                      </div>
                    </div>
                    <div className="attendance-list">
                      {active.map((p) => (
                        <label
                          className={
                            g.attendance.includes(p.id)
                              ? "attendance selected"
                              : "attendance"
                          }
                          key={p.id}
                        >
                          <input
                            type="checkbox"
                            checked={g.attendance.includes(p.id)}
                            onChange={(e) =>
                              change({
                                attendance: e.target.checked
                                  ? [...g.attendance, p.id]
                                  : g.attendance.filter((id) => id !== p.id),
                              })
                            }
                          />
                          <span className="avatar">
                            {p.name
                              .split(" ")
                              .slice(0, 2)
                              .map((n) => n[0])
                              .join("")}
                          </span>
                          <span className="player-name">
                            {p.name}
                            {p.willing && (
                              <small>
                                GK volunteer ·{" "}
                                {p.priority === 0
                                  ? "Primary"
                                  : p.priority === 1
                                    ? "First backup"
                                    : p.priority === 2
                                      ? "Second backup"
                                      : "Volunteer"}
                              </small>
                            )}
                          </span>
                          {g.attendance.includes(p.id) && (
                            <Check className="attendance-check" size={17} />
                          )}
                        </label>
                      ))}
                    </div>
                    <div className="attendance-footer">
                      <span>{attending.length} attending</span>
                      <span>
                        {Math.max(0, attending.length - 7)} on the bench
                      </span>
                      <button
                        className="text-button"
                        onClick={() => change({ attendance: [] })}
                      >
                        Clear
                      </button>
                    </div>
                  </section>
                </div>
                <div className="planner-right">
                  <section className="card plan-summary">
                    <div className="eyebrow">THE GAME PLAN</div>
                    <h2>
                      Seven on.
                      <br /> Everyone involved.
                    </h2>
                    <div className="summary-numbers">
                      <div>
                        <strong>{attending.length}</strong>
                        <span>attending</span>
                      </div>
                      <div>
                        <strong>7</strong>
                        <span>on the field</span>
                      </div>
                      <div>
                        <strong>{Math.max(0, attending.length - 7)}</strong>
                        <span>on the bench</span>
                      </div>
                    </div>
                    <div className="rules-list">
                      <p>
                        <Check size={16} />
                        {GAME_MINUTES} minutes · countdown clock
                      </p>
                      <p>
                        <Check size={16} />1 goalkeeper · 3 defenders · 1
                        midfielder · 2 forwards
                      </p>
                      <p>
                        <Check size={16} />
                        Two goalkeepers · switch at {clock(HALF_MINUTES)}
                      </p>
                      <p>
                        <Check size={16} />
                        Near-even non-goalkeeper minutes + fewer substitutions
                      </p>
                    </div>
                    <button
                      className="primary generate"
                      onClick={generatePlan}
                      disabled={busy}
                    >
                      {busy
                        ? "Building your plan…"
                        : g.plan
                          ? "Regenerate plan"
                          : "Generate game plan"}
                      <Shuffle size={19} />
                    </button>
                    <p className="micro">
                      A fresh variation each time. Season stats only change when
                      you record kickoff.
                    </p>
                  </section>
                  <section className="card">
                    <div className="card-title">
                      <span className="step">03</span>
                      <h2>Goalkeeper plan</h2>
                    </div>
                    <p className="muted">
                      Automatic: primary volunteers, then Izzy, Mak, and other
                      volunteers. First-half order favors fewer prior GK starts.
                      Both keepers receive equal field time wherever their
                      eligible positions allow, with at least 3 minutes each
                      where feasible and a 14-minute target for each. Any
                      position exception is shown on the flyer.
                    </p>
                    {g.date === "2026-11-07" && (
                      <div className="info">
                        November 7 exception: Maddie first half and Izzy second
                        half when available and willing. Manual choices take
                        precedence.
                      </div>
                    )}
                    {[
                      "First selection / 1st half if locked",
                      "Second selection / 2nd half if locked",
                    ].map((label, i) => (
                      <label key={i}>
                        {label}
                        <select
                          value={g.keepers[i]}
                          onChange={(e) => {
                            const k = [...g.keepers] as [string, string];
                            k[i] = e.target.value;
                            change({ keepers: k });
                          }}
                        >
                          <option value="">Automatic</option>
                          {attending.map((p) => (
                            <option value={p.id} key={p.id}>
                              {p.name}
                              {!p.willing ? " (not willing)" : ""}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                    <label className="check-row">
                      <input
                        type="checkbox"
                        checked={g.orderLocked}
                        onChange={(e) =>
                          change({ orderLocked: e.target.checked })
                        }
                      />{" "}
                      Lock the selected first / second-half order
                    </label>
                    <label className="check-row">
                      <input
                        type="checkbox"
                        checked={g.override}
                        onChange={(e) => change({ override: e.target.checked })}
                      />{" "}
                      Explicitly allow my selected non-volunteer goalkeeper(s)
                    </label>
                  </section>
                  <section className="card">
                    <h2>
                      Kickoff locks <span className="optional">optional</span>
                    </h2>
                    <p className="muted">
                      Lock a starter to a field position. Eligible positions
                      still apply.
                    </p>
                    {roles.slice(1).map((r, i) => (
                      <label className="lock-row" key={i}>
                        <span>
                          {r}
                          {roles.filter((role) => role === r).length > 1
                            ? ` ${roles.slice(1, i + 2).filter((role) => role === r).length}`
                            : ""}
                        </span>
                        <select
                          value={g.locks[i + 1] || ""}
                          onChange={(e) =>
                            change({
                              locks: { ...g.locks, [i + 1]: e.target.value },
                            })
                          }
                        >
                          <option value="">Randomized / fair</option>
                          {attending.map((p) => (
                            <option value={p.id} key={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                  </section>
                </div>
              </div>
            </>
          )}
          {tab === 1 &&
            (!shownPlan ? (
              <Empty
                title="Your game plan starts here."
                text="Confirm attendance, then generate a lineup and coaching flyer."
                action={() => setTab(0)}
                label="Go to Game Planner"
              />
            ) : (
              <>
                <div className="flyer-toolbar">
                  <div>
                    <b>Coaching flyer</b>
                    <span>
                      Version {shownPlan.version} · seed {shownPlan.seed}
                    </span>
                  </div>
                  <div className="button-row">
                    <button
                      className="secondary"
                      onClick={() => window.print()}
                      disabled={stale}
                    >
                      <Printer size={17} /> Print / PDF
                    </button>
                    <button
                      className="secondary"
                      onClick={png}
                      disabled={busy || stale}
                    >
                      <Download size={17} /> PNG
                    </button>
                    <button
                      className="secondary"
                      onClick={() =>
                        download(
                          flyerText(flyerGame, shownPlan!),
                          `touchline-${g.date}-v${shownPlan!.version}.txt`,
                          "text/plain",
                        )
                      }
                      disabled={stale}
                    >
                      Download text
                    </button>
                    <button
                      className="secondary"
                      onClick={share}
                      disabled={stale}
                    >
                      <Share2 size={17} /> Share
                    </button>
                    <button
                      className="primary"
                      onClick={generatePlan}
                      disabled={busy}
                    >
                      <Shuffle size={17} /> Regenerate
                    </button>
                  </div>
                </div>
                {stale ? (
                  <div className="warning">
                    This plan is outdated. Game length, attendance, date, locks
                    or roster settings changed. Regenerate before using or
                    recording it.
                  </div>
                ) : recordedView ? (
                  <div className="info">
                    Viewing the saved plan from recorded kickoff. Season
                    corrections are shown in the Season Tracker.{" "}
                    <button
                      className="text-button"
                      onClick={() => setRecordedView(false)}
                    >
                      Back to current draft
                    </button>
                  </div>
                ) : (
                  <div className="record-bar">
                    <span>
                      <b>
                        {g.record
                          ? "Recorded game"
                          : "Review the minutes below."}
                      </b>
                      <small>
                        {g.record
                          ? "Replace results explicitly after any correction."
                          : "Generating a plan does not record attendance or starts."}
                      </small>
                    </span>
                    <button
                      className="secondary"
                      onClick={() => confirmRecord(false)}
                    >
                      {g.record
                        ? "Correct recorded starters"
                        : "Confirm Kickoff / Record Starters"}
                    </button>
                    <button
                      className="primary"
                      onClick={() => confirmRecord(true)}
                    >
                      Complete game / Record minutes
                    </button>
                  </div>
                )}
                <div className={stale ? "flyer-wrap stale" : "flyer-wrap"}>
                  <Flyer game={flyerGame} plan={shownPlan} />
                </div>
              </>
            ))}
          {tab === 2 && (
            <>
              <div className="stat-cards">
                <div className="card">
                  <span>GAMES PLAYED</span>
                  <strong>{state.games.filter((x) => x.record).length}</strong>
                </div>
                <div className="card">
                  <span>FUTURE SCHEDULED</span>
                  <strong>
                    {
                      state.games.filter(
                        (x) =>
                          !x.record &&
                          x.date >= new Date().toLocaleDateString("en-CA"),
                      ).length
                    }
                  </strong>
                </div>
                <div className="card">
                  <span>COMPLETED MINUTES</span>
                  <strong>
                    {Math.round(
                      state.games.reduce(
                        (sum, x) =>
                          sum +
                          (x.record?.completed
                            ? Object.values(x.record.minutes).reduce(
                                (a, b) => a + b,
                                0,
                              )
                            : 0),
                        0,
                      ),
                    )}
                  </strong>
                </div>
              </div>
              <section className="card">
                <h2>Next starting opportunities</h2>
                <p className="muted">
                  Lower start percentages earn better odds. Kickoff alone counts
                  as a start. Minutes count only after completing a game.
                </p>
                <div className="due-list">
                  {active
                    .slice()
                    .sort(
                      (a, b) =>
                        history[a.id].ratio - history[b.id].ratio ||
                        history[b.id].attended - history[a.id].attended,
                    )
                    .slice(0, 4)
                    .map((p) => (
                      <div key={p.id}>
                        <span>{p.name}</span>
                        <b>{Math.round(history[p.id].ratio * 100)}% started</b>
                      </div>
                    ))}
                </div>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        {[
                          "Player",
                          "Attended",
                          "Starts",
                          "Start %",
                          "D / M / F starts",
                          "GK starts",
                          "Total minutes",
                          "GK minutes",
                        ].map((x) => (
                          <th key={x}>{x}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {state.roster.map((p) => {
                        const s = history[p.id];
                        return (
                          <tr key={p.id}>
                            <td>
                              {p.name}
                              {!p.active ? " (archived)" : ""}
                            </td>
                            <td>{s.attended}</td>
                            <td>{s.starts}</td>
                            <td>{Math.round(s.ratio * 100)}%</td>
                            <td>
                              {s.positions.D} / {s.positions.M} /{" "}
                              {s.positions.F}
                            </td>
                            <td>{s.gkStarts}</td>
                            <td>{clock(s.minutes)}</td>
                            <td>{clock(s.gkMinutes)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
              <section className="card">
                <h2>Record an older game</h2>
                <p className="muted">
                  Create a draft with its past date, attendance and actual seven
                  starter locks. Generate and review the plan, then record
                  kickoff. Complete it only if the planned minutes reflect what
                  happened; use the results editor below for actual attendance,
                  starter and minute corrections.
                </p>
                <button className="secondary" onClick={addGame}>
                  <Plus size={17} /> Add past game
                </button>
              </section>
              <HistoryEditor
                state={state}
                setState={setState}
                setMessage={setMessage}
              />
            </>
          )}
          {tab === 3 && (
            <>
              <section className="card">
                <h2>Your roster</h2>
                <p className="muted">
                  Everyone starts flexible. Field eligibility is a hard
                  constraint. Priority 0 = primary, 1 = first backup, 2 = second
                  backup, 3+ = other volunteers.
                </p>
                <div className="roster-list">
                  {state.roster.map((p) => (
                    <div
                      className={
                        p.active ? "roster-row" : "roster-row archived"
                      }
                      key={p.id}
                    >
                      <label className="name-edit">
                        Player name
                        <input
                          value={p.name}
                          onChange={(e) =>
                            updatePlayer(p.id, { name: e.target.value })
                          }
                        />
                      </label>
                      <label className="check-row">
                        <input
                          type="checkbox"
                          checked={p.willing}
                          onChange={(e) =>
                            updatePlayer(p.id, { willing: e.target.checked })
                          }
                        />{" "}
                        GK volunteer
                      </label>
                      <label>
                        GK priority
                        <input
                          type="number"
                          min="0"
                          max="99"
                          value={p.priority}
                          onChange={(e) =>
                            updatePlayer(p.id, {
                              priority: Math.max(0, Number(e.target.value)),
                            })
                          }
                        />
                      </label>
                      <fieldset>
                        <legend>Eligible field positions</legend>
                        {(["D", "M", "F"] as Position[]).map((r) => (
                          <label key={r}>
                            <input
                              type="checkbox"
                              checked={p.positions.includes(r)}
                              onChange={(e) =>
                                updatePlayer(p.id, {
                                  positions: e.target.checked
                                    ? [...p.positions, r]
                                    : p.positions.filter((x) => x !== r),
                                })
                              }
                            />
                            {r}
                          </label>
                        ))}
                      </fieldset>
                      <button
                        className="text-button"
                        onClick={() => {
                          if (
                            p.active &&
                            !confirm(
                              "Remove this player from future attendance selections? History is preserved.",
                            )
                          )
                            return;
                          setState({
                            ...state,
                            roster: state.roster.map((x) =>
                              x.id === p.id ? { ...x, active: !p.active } : x,
                            ),
                            games: state.games.map((x) =>
                              x.record
                                ? x
                                : {
                                    ...x,
                                    attendance: x.attendance.filter(
                                      (id) => id !== p.id,
                                    ),
                                  },
                            ),
                          });
                        }}
                      >
                        {p.active ? "Remove" : "Restore"}
                      </button>
                    </div>
                  ))}
                </div>
                <button
                  className="secondary"
                  onClick={() =>
                    setState({
                      ...state,
                      roster: [
                        ...state.roster,
                        {
                          id: crypto.randomUUID(),
                          name: "New player",
                          willing: false,
                          priority: 3,
                          positions: ["D", "M", "F"],
                          active: true,
                        },
                      ],
                    })
                  }
                >
                  <Plus size={17} /> Add player
                </button>
              </section>
              <section className="card">
                <h2>Storage & backups</h2>
                <p>
                  This app saves to local browser storage. It does not sync
                  automatically between devices. Use Export Backup and Import
                  Backup to transfer your season. No attendance or season
                  records are sent to GitHub.
                </p>
                <div className="button-row">
                  <button
                    className="secondary"
                    onClick={() =>
                      download(
                        JSON.stringify(state, null, 2),
                        "touchline-season.json",
                      )
                    }
                  >
                    <Download size={17} /> Export Backup
                  </button>
                  <button
                    className="secondary"
                    onClick={() => importRef.current?.click()}
                  >
                    Import Backup
                  </button>
                  <button
                    className="danger"
                    onClick={() => {
                      if (
                        confirm(
                          "Reset the season? This removes recorded results from all games. Export a backup first. Drafts and roster will remain.",
                        )
                      )
                        setState({
                          ...state,
                          games: state.games.map((x) => ({
                            ...x,
                            record: undefined,
                            finalized: undefined,
                          })),
                        });
                    }}
                  >
                    Reset season
                  </button>
                </div>
              </section>
            </>
          )}
          {tab === 4 && (
            <section className="card">
              <div className="card-title">
                <h2>All your matches</h2>
                <button className="secondary" onClick={addGame}>
                  <Plus size={16} /> New draft
                </button>
              </div>
              {state.games
                .slice()
                .sort((a, b) => b.date.localeCompare(a.date))
                .map((x) => (
                  <div className="saved-game" key={x.id}>
                    <div>
                      <b>{x.opponent || "Indoor match"}</b>
                      <span>
                        {x.date} · {x.attendance.length} attending ·{" "}
                        {x.record
                          ? x.record.completed
                            ? "Completed"
                            : "Kickoff recorded"
                          : "Draft"}{" "}
                        {x.plan ? `· v${x.plan.version}` : ""}
                        {outdated(x, state.roster) ? " · Outdated" : ""}
                      </span>
                    </div>
                    <button
                      className="secondary"
                      onClick={() => {
                        setRecordedView(false);
                        setSelected(x.id);
                        setTab(x.plan ? 1 : 0);
                      }}
                    >
                      Open <ArrowRight size={16} />
                    </button>
                    {x.finalized && (
                      <button
                        className="secondary"
                        onClick={() => {
                          setRecordedView(true);
                          setSelected(x.id);
                          setTab(1);
                        }}
                      >
                        Recorded plan
                      </button>
                    )}
                    <button
                      className="text-button"
                      onClick={() => {
                        if (
                          confirm("Delete this game and any recorded results?")
                        ) {
                          const remaining = state.games.filter(
                            (y) => y.id !== x.id,
                          );
                          if (!remaining.length) remaining.push(newGame());
                          setState({ ...state, games: remaining });
                          if (selected === x.id) setSelected(remaining[0].id);
                        }
                      }}
                    >
                      Delete
                    </button>
                  </div>
                ))}
            </section>
          )}
          <footer className="app-footer">
            <span>Made for the moments that matter on the field.</span>
            <span>Local browser storage · No automatic device sync</span>
          </footer>
          <input
            hidden
            ref={importRef}
            type="file"
            accept=".json,application/json"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                const s = parseBackup(await file.text());
                if (
                  confirm(
                    "Replace this browser’s roster, drafts and season records with this backup? Export your current season first.",
                  )
                ) {
                  setState(s);
                  setSelected(s.games[0]?.id || "");
                  setMessage("Season backup imported.");
                }
              } catch (err) {
                setMessage((err as Error).message);
              }
              e.target.value = "";
            }}
          />
        </main>
      </div>
    </div>
  );
}
function Empty({
  title,
  text,
  action,
  label,
}: {
  title: string;
  text: string;
  action: () => void;
  label: string;
}) {
  return (
    <section className="card empty">
      <CalendarDays size={40} />
      <h2>{title}</h2>
      <p>{text}</p>
      <button className="primary" onClick={action}>
        {label}
        <ArrowRight size={17} />
      </button>
    </section>
  );
}
function HistoryEditor({
  state,
  setState,
  setMessage,
}: {
  state: State;
  setState: (s: State) => void;
  setMessage: (s: string) => void;
}) {
  const [editing, setEditing] = useState("");
  const [record, setRecord] = useState<NonNullable<Game["record"]> | null>(
    null,
  );
  const duration = record ? recordDuration(record) : GAME_MINUTES;
  const recordFormation = record?.formation ?? "2-1-3";
  const defenders = recordFormation === "3-1-2" ? 3 : 2;
  const forwards = recordFormation === "3-1-2" ? 2 : 3;
  const save = () => {
    if (!record) return;
    try {
      const counts: Record<string, number> = {};
      for (const role of Object.values(record.roles))
        counts[role] = (counts[role] || 0) + 1;
      if (
        counts.GK !== 1 ||
        counts.D !== defenders ||
        counts.M !== 1 ||
        counts.F !== forwards ||
        Object.keys(record.roles).length !== 7
      )
        throw Error(
          `Select exactly seven kickoff starters: 1 GK, ${defenders} defenders, 1 midfielder and ${forwards} forwards.`,
        );
      if (
        record.completed &&
        (Object.values(record.minutes).reduce(
          (a, b) => a + Math.round(b * 60),
          0,
        ) !==
          duration * 7 * 60 ||
          Object.values(record.gkMinutes).reduce(
            (a, b) => a + Math.round(b * 60),
            0,
          ) !==
            duration * 60)
      )
        throw Error(
          `Completed totals must equal ${duration * 7} playing minutes and ${duration} goalkeeper minutes.`,
        );
      for (const id of record.attendance)
        if ((record.gkMinutes[id] || 0) > (record.minutes[id] || 0))
          throw Error(
            "Goalkeeper minutes cannot exceed total playing minutes.",
          );
      const s = {
        ...state,
        games: state.games.map((g) =>
          g.id === editing ? { ...g, record } : g,
        ),
      };
      parseBackup(JSON.stringify(s));
      if (
        !confirm(
          "Replace this game’s actual results? Statistics will be recalculated without double counting.",
        )
      )
        return;
      setState(s);
      setEditing("");
      setRecord(null);
      setMessage(
        "History corrected. Season statistics now reflect the actual attendance, starters and minutes.",
      );
    } catch (e) {
      setMessage((e as Error).message);
    }
  };
  return (
    <section className="card">
      <h2>Recorded history & corrections</h2>
      <p className="muted">
        Edit actual results below. Each correction replaces one record. The
        recorded coaching flyer remains available in Saved Games as a snapshot
        of the plan.
      </p>
      {state.games
        .filter((g) => g.record)
        .map((g) => (
          <div className="history-item" key={g.id}>
            <b>
              {g.date} · {g.opponent || "Indoor match"}
            </b>
            <button
              className="text-button"
              onClick={() => {
                setEditing(g.id);
                setRecord(structuredClone(g.record!));
              }}
            >
              Edit actual results
            </button>
          </div>
        ))}
      {editing && record && (
        <div className="history-form">
          <label className="check-row">
            <input
              type="checkbox"
              checked={record.completed}
              onChange={(e) =>
                setRecord({ ...record, completed: e.target.checked })
              }
            />{" "}
            Game completed — include minutes in season totals
          </label>
          <p className="muted">
            Game length: {duration} minutes. Recorded formation: 1 GK,{" "}
            {defenders} defenders, 1 midfielder, {forwards} forwards. Enter
            decimal minutes (e.g. 25:12 = 25.2).
          </p>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Attended</th>
                  <th>Player</th>
                  <th>Kickoff position</th>
                  <th>Total minutes</th>
                  <th>GK minutes</th>
                </tr>
              </thead>
              <tbody>
                {state.roster.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <input
                        aria-label={`Attended: ${p.name}`}
                        type="checkbox"
                        checked={record.attendance.includes(p.id)}
                        onChange={(e) => {
                          const r = structuredClone(record);
                          if (e.target.checked) {
                            r.attendance.push(p.id);
                            r.minutes[p.id] = 0;
                            r.gkMinutes[p.id] = 0;
                          } else {
                            r.attendance = r.attendance.filter(
                              (id) => id !== p.id,
                            );
                            r.starters = r.starters.filter((id) => id !== p.id);
                            delete r.roles[p.id];
                            delete r.minutes[p.id];
                            delete r.gkMinutes[p.id];
                          }
                          setRecord(r);
                        }}
                      />
                    </td>
                    <td>{p.name}</td>
                    <td>
                      <select
                        aria-label={`Kickoff position: ${p.name}`}
                        disabled={!record.attendance.includes(p.id)}
                        value={record.roles[p.id] || ""}
                        onChange={(e) => {
                          const r = structuredClone(record);
                          if (e.target.value) {
                            r.roles[p.id] = e.target
                              .value as (typeof roles)[number];
                            if (!r.starters.includes(p.id))
                              r.starters.push(p.id);
                          } else {
                            delete r.roles[p.id];
                            r.starters = r.starters.filter((id) => id !== p.id);
                          }
                          setRecord(r);
                        }}
                      >
                        <option value="">Bench</option>
                        {["GK", "D", "M", "F"].map((r) => (
                          <option key={r}>{r}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input
                        type="number"
                        aria-label={`Total minutes: ${p.name}`}
                        disabled={!record.attendance.includes(p.id)}
                        min="0"
                        max={duration}
                        step={1 / 60}
                        value={record.minutes[p.id] || 0}
                        onChange={(e) =>
                          setRecord({
                            ...record,
                            minutes: {
                              ...record.minutes,
                              [p.id]: Number(e.target.value),
                            },
                          })
                        }
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        aria-label={`GK minutes: ${p.name}`}
                        disabled={!record.attendance.includes(p.id)}
                        min="0"
                        max={duration}
                        step={1 / 60}
                        value={record.gkMinutes[p.id] || 0}
                        onChange={(e) =>
                          setRecord({
                            ...record,
                            gkMinutes: {
                              ...record.gkMinutes,
                              [p.id]: Number(e.target.value),
                            },
                          })
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted">
            {record.attendance.length} attended · {record.starters.length}{" "}
            kickoff starters ·{" "}
            {Math.round(
              Object.values(record.minutes).reduce((a, b) => a + b, 0) * 60,
            ) / 60}{" "}
            / {duration * 7}
            minutes ·{" "}
            {Math.round(
              Object.values(record.gkMinutes).reduce((a, b) => a + b, 0) * 60,
            ) / 60}{" "}
            / {duration} GK minutes
          </p>
          <div className="button-row">
            <button className="primary" onClick={save}>
              Save correction
            </button>
            <button
              className="secondary"
              onClick={() => {
                setEditing("");
                setRecord(null);
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
