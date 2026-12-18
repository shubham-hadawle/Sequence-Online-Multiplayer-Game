"use client";
import { useState, useEffect, useRef } from "react";
import {
  Volume2,
  VolumeX,
  BookOpen,
  Users,
  Copy,
  X,
  Check,
  UserRound,
  Crown,
  KeyRound,
  Plus,
  LogOut,
  ChevronUp,
  Clock3,
  Layers,
  RotateCcw,
} from "lucide-react";
import { gameOrigin } from "../lib/endpoints";
import { subscribe } from "../lib/watch";
import { Board, Chip, Face, Emblem } from "./board";
import {
  type View,
  dead,
  kind,
  colors,
  teamsFor,
  deals,
  canPlay,
  stock,
} from "../lib/game";
let audio: AudioContext | undefined;
function ping(turn = false) {
  try {
    audio ??= new AudioContext();
    const osc = audio.createOscillator(),
      gain = audio.createGain();
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.frequency.value = turn ? 720 : 330;
    gain.gain.value = 0.075;
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.18);
    osc.start();
    osc.stop(audio.currentTime + 0.2);
  } catch {}
}
export default function Page() {
  const [v, set] = useState<View | null>(null),
    [name, N] = useState(""),
    [code, C] = useState(""),
    [join, J] = useState(false);
  const [modal, M] = useState(""),
    [error, E] = useState(""),
    [busy, B] = useState(false),
    [offline, O] = useState(false),
    [mute, S] = useState(false),
    [slot, A] = useState(-1),
    [copied, P] = useState(false);
  const live = useRef<View | null>(null),
    key = useRef(""),
    lock = useRef(false),
    muted = useRef(false);
  const queued = useRef<View | null>(null);
  function receive(next: View) {
    const old = live.current;
    if (!old || old.code !== next.code || old.rev >= next.rev) return;
    if (lock.current) {
      queued.current = next;
      return;
    }
    if (
      next.phase === "game" &&
      old.turn !== next.turn &&
      next.turn === next.me &&
      !muted.current
    )
      ping(true);
    if (old.phase !== next.phase) M("");
    live.current = next;
    set(next);
    O(false);
    E("");
    A(-1);
  }
  function reset() {
    live.current = null;
    set(null);
    J(false);
    C("");
    M("");
    O(false);
    A(-1);
    P(false);
    history.replaceState(null, "", "/");
  }
  async function send(
    action: string,
    data: Record<string, unknown> = {},
    signal?: AbortSignal,
  ) {
    const poll = action === "sync",
      old = live.current;
    if (lock.current || (poll && !old)) return;
    if (!poll) {
      lock.current = true;
      B(true);
      E("");
      if (!muted.current) ping();
    }
    try {
      const res = await fetch(gameOrigin(location.origin) + "/api/table", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          code: old?.code || code,
          rev: old?.rev,
          key: key.current,
          name,
          ...data,
        }),
        signal: signal ?? AbortSignal.timeout(8000),
      });
      if (poll && (signal?.aborted || lock.current || old !== live.current))
        return;
      if (res.status >= 500 || res.status === 429) throw Error("Unavailable");
      O(false);
      if (res.status === 204) return true;
      const next = (await res.json()) as View & {
        error?: string;
        left?: boolean;
      };
      if (poll && (signal?.aborted || lock.current || old !== live.current))
        return;
      if (next.error) {
        if (poll || action === "resume") reset();
        E(next.error);
        return;
      }
      if (next.left) {
        reset();
        return;
      }
      if (!poll && action !== "resume") localStorage.seqName = name.trim();
      localStorage["seqSeat" + next.code] = key.current;
      if (
        old &&
        next.phase === "game" &&
        old.turn !== next.turn &&
        next.turn === next.me &&
        !muted.current
      )
        ping(true);
      live.current = next;
      set(next);
      A(-1);
      E("");
      if (!poll || old?.phase !== next.phase) M("");
      if (!old) history.replaceState(null, "", "/?room=" + next.code);
      return true;
    } catch {
      if (poll && (old !== live.current || signal?.aborted || lock.current))
        return;
      if (poll) O(true);
      else E("Connection interrupted. Please retry.");
    } finally {
      if (!poll) {
        lock.current = false;
        if (queued.current) {
          receive(queued.current);
          queued.current = null;
        }
        B(false);
      }
    }
  }
  useEffect(() => {
    key.current =
      localStorage.seqKey ?? (localStorage.seqKey = crypto.randomUUID());
    muted.current = localStorage.seqMute === "yes";
    S(muted.current);
    N(localStorage.seqName || "");
    const room = new URLSearchParams(location.search)
      .get("room")
      ?.toUpperCase();
    if (room) {
      C(room);
      J(true);
      if (localStorage["seqSeat" + room] === key.current)
        void send("resume", { code: room, action: "sync" });
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        M("");
        A(-1);
      }
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);
  useEffect(() => {
    if (!v || document.documentElement.dataset.live !== "ws") return;
    return subscribe(v.code, key.current, receive, () => {
      void send("sync");
    });
  }, [v?.code]);
  // Restart immediately on every accepted move. Timers from a previous
  // turn must never delay or overwrite the next one.
  useEffect(() => {
    const state = live.current;
    if (!state || document.documentElement.dataset.live === "ws") return;
    let timer: number,
      pending: AbortController | undefined,
      failures = 0;
    async function watch() {
      if (!state || live.current !== state) return;
      const waiting =
        !document.hidden && state.phase === "game" && state.turn !== state.me;
      const controller = new AbortController();
      pending = controller;
      const timeout = window.setTimeout(
        () => controller.abort("timeout"),
        8000,
      );
      const began = performance.now();
      const ok = await send("sync", { wait: waiting }, controller.signal);
      clearTimeout(timeout);
      if (controller !== pending || live.current !== state) return;
      if (controller.signal.aborted) O(true);
      failures = ok ? 0 : Math.min(4, failures + 1);
      const delay = document.hidden
        ? 5000
        : failures
          ? 300 * 2 ** failures
          : waiting
            ? performance.now() - began < 250
              ? 180
              : 0
            : state.phase === "lobby"
              ? 700
              : 1400;
      if (delay) timer = window.setTimeout(watch, delay);
      else void watch();
    }
    function stop() {
      clearTimeout(timer);
      pending?.abort();
      pending = undefined;
    }
    function wake() {
      stop();
      failures = 0;
      if (document.hidden) timer = window.setTimeout(watch, 5000);
      else void watch();
    }
    wake();
    document.addEventListener("visibilitychange", wake);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", wake);
    };
  }, [v]);
  const host = v?.me === 0,
    game = v && v.phase !== "lobby",
    mine = v?.phase === "game" && v.turn === v.me;
  const n = v?.players.length || 0,
    choices = teamsFor(n),
    teams = game
      ? v.teams
      : choices.includes(v?.teams || 2)
        ? v?.teams || 2
        : choices[0] || 2;
  const team = v ? v.me % teams : 0,
    card = v?.hand[slot],
    isDead = v && card && dead(v, card);
  const invite = async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      P(true);
      setTimeout(() => P(false), 2200);
    } catch {
      E("Copy the link from your address bar.");
    }
  };
  const players = v && (
    <div className="players">
      {v.players.map((p, i) => (
        <div
          key={p.name}
          className={v.phase === "game" && v.turn === i ? "active" : ""}
        >
          <Chip t={i % teams} />
          <strong>
            {p.name}
            {i === v.me ? " (you)" : ""}
          </strong>
          {!i && <Crown size={15} />}
          {game ? (
            <>
              {p.top && <Face c={p.top} />}
              <small>{p.count} cards</small>
            </>
          ) : host && i > 0 ? (
            <>
              {i > 1 && (
                <button
                  aria-label={"Move " + p.name + " up"}
                  onClick={() => send("reorder", { index: i })}
                >
                  <ChevronUp />
                </button>
              )}
              <button
                aria-label={"Remove " + p.name}
                onClick={() => send("remove", { index: i })}
              >
                <X />
              </button>
            </>
          ) : null}
        </div>
      ))}
    </div>
  );
  const rules = (
    <>
      <h2>How to play</h2>
      <p>
        <b>Set the table.</b> Play individually with 2 or 3 people. Teams can
        play with 4, 6, 8, 9, 10 or 12 players. Larger groups alternate seats
        between equal teams. The host chooses the team count when either works.
      </p>
      <p>
        <b>Connect five.</b> Form a horizontal, vertical or diagonal line. Each
        corner counts for every color. Two teams need two sequences, three teams
        need one. Completed lines are locked and can share at most one space.
      </p>
      <p>
        <b>On your turn</b>, choose a card and tap a highlighted space. Your
        discard appears by your name. A replacement is drawn automatically.
        Discards are shuffled when needed.
      </p>
      <p>
        <b>Two-eyed Jacks</b> (J♣ J♦) place a chip on any open space.{" "}
        <b>One-eyed Jacks</b> (J♠ J♥) remove one unlocked opposing chip and
        end your turn.
      </p>
      <p>
        <b>Dead cards.</b> If both matches are occupied, exchange one dead card
        before your move, once per turn. If you have no legal move after this,
        pass.
      </p>
      <p>
        Refresh the same room in the same browser to reconnect. Rooms expire
        after 24 hours without a move or lobby change.
      </p>
      <button className="gold" onClick={() => M("")}>
        Got it
      </button>
    </>
  );
  return (
    <main className={game ? "playing" : ""}>
      <header>
        <div className="brand">
          <Emblem />
          <span>
            SEQUENCE
            <small className="credit">~ made by Shubham's Studio</small>
          </span>
        </div>
        <nav>
          <button
            className="icon"
            aria-label={mute ? "Enable sound" : "Mute"}
            onClick={() => {
              muted.current = !mute;
              S(!mute);
              localStorage.seqMute = mute ? "no" : "yes";
              if (mute) ping();
            }}
          >
            {mute ? <VolumeX /> : <Volume2 />}
          </button>
          <button onClick={() => M("rules")}>
            <BookOpen />
            How to play
          </button>
          {v && (
            <button onClick={() => M("leave")}>
              <LogOut />
              Leave
            </button>
          )}
        </nav>
      </header>
      <div className="layout">
        <section className="table">
          {game && (
            <div className="turn">
              <Chip t={v.turn % teams} />
              <b>
                {v.phase === "over"
                  ? v.winner < 0
                    ? "Draw"
                    : colors[v.winner] + " wins!"
                  : mine
                    ? "Your turn"
                    : v.players[v.turn].name + "’s turn"}
              </b>
              <small>{v.log[0]}</small>
            </div>
          )}
          <Board
            v={game ? v : null}
            slot={slot}
            busy={busy}
            act={(index) => send("move", { slot, index })}
          />
          {game && v.phase === "game" ? (
            <div className="rack">
              <div className="hint">
                <span>Your hand</span>
                {mine ? (
                  isDead && !v.exchanged ? (
                    <button onClick={() => send("trade", { slot })}>
                      Exchange dead card
                    </button>
                  ) : !canPlay(v, v.hand, team) &&
                    (v.exchanged || !v.hand.some((c) => dead(v, c))) ? (
                    <button onClick={() => send("pass")}>Pass turn</button>
                  ) : (
                    <small>
                      {!card
                        ? "Select a card"
                        : isDead
                          ? "Dead card · choose another"
                          : kind(card) === "remove"
                            ? canPlay(v, [card], team)
                              ? "Remove an opposing chip"
                              : "No removable chips · choose another"
                            : kind(card) === "wild"
                              ? "Place on any open space"
                              : "Choose a highlighted space"}
                    </small>
                  )
                ) : (
                  <small>Waiting for your turn</small>
                )}
              </div>
              <div className="hand">
                {v.hand.map((c, i) => (
                  <button
                    key={i}
                    className={
                      (i === slot ? "chosen " : "") + (dead(v, c) ? "dead" : "")
                    }
                    disabled={!mine || busy}
                    onClick={() => {
                      A(i === slot ? -1 : i);
                      if (!mute) ping();
                    }}
                  >
                    <Face c={c} />
                    <span>
                      {c[0] === "J"
                        ? kind(c) === "remove"
                          ? "Remove"
                          : "Wild"
                        : dead(v, c)
                          ? "Dead"
                          : ""}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            !game && (
              <div className="caption">
                <Users />
                2–12 players <i>◆</i>
                <Clock3 />
                Turn-based
              </div>
            )
          )}
        </section>
        {!v ? (
          <section className="entry">
            <div className="ornament">
              ♠ <span>♥</span> ♣ <span>♦</span>
            </div>
            <h1>Play online</h1>
            <p>Gather your friends for a game of Sequence.</p>
            <div className="tabs">
              {["Create room", "Join room"].map((l, i) => (
                <button
                  key={i}
                  className={join === !!i ? "selected" : ""}
                  onClick={() => {
                    J(!!i);
                    E("");
                  }}
                >
                  {l}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                send(join ? "join" : "create");
              }}
            >
              <label>
                Your name
                <div>
                  <UserRound />
                  <input
                    required
                    maxLength={16}
                    placeholder="Enter your name"
                    value={name}
                    onChange={(e) => N(e.target.value)}
                  />
                </div>
              </label>
              {join && (
                <label>
                  Room code
                  <div>
                    <KeyRound />
                    <input
                      placeholder="6-character code"
                      required
                      minLength={6}
                      maxLength={6}
                      value={code}
                      onChange={(e) => C(e.target.value.toUpperCase().trim())}
                    />
                  </div>
                </label>
              )}
              <button className="gold" disabled={busy}>
                {join ? <Users /> : <Plus />}
                {join ? "Join room" : "Create room"}
              </button>
            </form>
            <small className="note">
              {join
                ? "Enter the code shared by your host."
                : "Share an invite link once your room is ready."}
            </small>
          </section>
        ) : !game ? (
          <section className="lobby">
            <div className="eyebrow">Private room</div>
            <div className="room">
              <h2>{v.code}</h2>
              <button className="outline" onClick={invite}>
                {copied ? <Check /> : <Copy />}
                {copied ? "Copied" : "Copy invite"}
              </button>
            </div>
            <h3>
              Players <small>{n} / 12</small>
            </h3>
            {players}
            {choices.length > 1 && host && (
              <div className="tabs">
                {choices.map((t) => (
                  <button
                    key={t}
                    className={teams === t ? "selected" : ""}
                    onClick={() => send("teams", { teams: t })}
                  >
                    {t} teams
                  </button>
                ))}
              </div>
            )}
            <p>
              {!choices.length
                ? n === 1
                  ? "Invite friends to take a seat."
                  : "Add or remove players to split into equal teams."
                : (n <= 3 ? "Individual play" : teams + " alternating teams") +
                  " · " +
                  deals[n] +
                  " cards each"}
            </p>
            {host ? (
              <button
                className="gold"
                disabled={busy || !choices.length}
                onClick={() => send("start", { teams })}
              >
                Start game
              </button>
            ) : (
              <small>Waiting for the host to start…</small>
            )}
          </section>
        ) : (
          <section className="side">
            <div className="room">
              <span className="eyebrow">Room {v.code}</span>
              <span>
                <Layers />
                {v.remaining} left
              </span>
            </div>
            <h3>Sequences</h3>
            <div className="scores">
              {colors.slice(0, teams).map((color, t) => (
                <div key={t}>
                  <Chip t={t} />
                  <span>
                    {color}
                    {team === t ? " · You" : ""}
                  </span>
                  <small>
                    {stock[t] - v.marks.filter((m) => m === t).length} chips
                  </small>
                  <b>
                    {v.lines[t].length} / {teams === 2 ? 2 : 1}
                  </b>
                </div>
              ))}
            </div>
            <h3>
              Players<button onClick={() => M("log")}>History</button>
            </h3>
            {players}
            {host && (
              <>
                {v.phase === "over" && (
                  <button
                    className="gold"
                    onClick={() => send("start", { teams })}
                  >
                    Play again
                  </button>
                )}
                <button className="back" onClick={() => M("reset")}>
                  <RotateCcw />
                  Return to lobby
                </button>
              </>
            )}
          </section>
        )}
      </div>
      {(error || offline) && (
        <button className="toast" onClick={() => E("")} role="alert">
          {offline ? "Reconnecting…" : error}
        </button>
      )}
      {modal && (
        <div className="shade" onClick={() => M("")}>
          <article
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <button className="close" aria-label="Close" onClick={() => M("")}>
              <X />
            </button>
            {modal === "rules" ? (
              rules
            ) : modal === "log" ? (
              <>
                <h2>Recent moves</h2>
                {v?.log.map((m, i) => (
                  <p key={i}>{m}</p>
                ))}
              </>
            ) : (
              <>
                <h2>
                  {modal === "leave" ? "Leave room?" : "Return to lobby?"}
                </h2>
                <p>
                  {v?.phase === "game"
                    ? "This ends the round for everyone. "
                    : ""}
                  {modal === "leave"
                    ? "You’ll give up your seat."
                    : "Everyone keeps their seat."}
                </p>
                <button
                  className="gold"
                  disabled={busy}
                  onClick={() => send(modal)}
                >
                  {modal === "leave" ? "Leave room" : "Return to lobby"}
                </button>
              </>
            )}
          </article>
        </div>
      )}
    </main>
  );
}
