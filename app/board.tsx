import { board, colors, legal, type View } from "../lib/game";
export const suits: Record<string, string> = {
  S: "♠",
  C: "♣",
  H: "♥",
  D: "♦",
};
export function Face({ c }: { c: string }) {
  if (c === "*") return <span className="star">✦</span>;
  return (
    <span className={"face " + ("DH".includes(c[1]) ? "red" : "black")}>
      <b>{c[0] === "T" ? "10" : c[0]}</b>
      <span>{suits[c[1]]}</span>
    </span>
  );
}
export function Chip({ t, locked = false }: { t: number; locked?: boolean }) {
  return (
    <span
      aria-label={colors[t] + (locked ? " locked" : "") + " chip"}
      className={"chip t" + t + (locked ? " locked" : "")}
    >
      <span>{locked ? "★" : ["♠", "♣", "♦"][t]}</span>
    </span>
  );
}
const sample: Record<number, number> = {
  12: 0,
  23: 0,
  34: 0,
  45: 0,
  56: 0,
  26: 1,
  36: 1,
  46: 1,
  63: 1,
  72: 1,
  75: 0,
  76: 0,
  78: 1,
  81: 0,
};
export function Board({
  v,
  slot,
  act,
  busy,
}: {
  v: View | null;
  slot: number;
  act: (i: number) => void;
  busy: boolean;
}) {
  const card = v?.hand[slot],
    team = v ? v.me % v.teams : 0;
  const pending = v?.phase === "game" && v.turn === v.me && card;
  return (
    <div aria-hidden={!v} className={"frame" + (!v ? " preview" : "")}>
      <div className="grid">
        {board.map((c, i) => {
          const t = v ? v.marks[i] : (sample[i] ?? -1);
          const on = pending && legal(v!, team, card, i);
          const locked = v
            ? v.lines.some((lines) => lines.some((l) => l.includes(i)))
            : [12, 23, 34, 45, 56].includes(i);
          return (
            <button
              key={i}
              disabled={!on || busy}
              onClick={() => act(i)}
              aria-label={
                (c === "*" ? "Free corner" : c) +
                " row " +
                (1 + Math.floor(i / 10)) +
                " column " +
                ((i % 10) + 1) +
                (t >= 0 ? " " + colors[t] : "")
              }
              className={
                "tile " +
                (c === "*" ? "corner " : "") +
                (on ? "valid " : "") +
                (v?.last === i ? "last " : "") +
                (locked ? "secured" : "")
              }
            >
              <Face c={c} />
              {t >= 0 && <Chip t={t} locked={locked} />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
export function Emblem() {
  return (
    <svg
      width="48"
      height="48"
      viewBox="0 0 60 60"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
    >
      <rect
        x="4"
        y="12"
        width="28"
        height="38"
        rx="4"
        transform="rotate(-22 18 31)"
        fill="#073128"
      />
      <rect
        x="23"
        y="10"
        width="29"
        height="40"
        rx="4"
        transform="rotate(16 37 30)"
        fill="#073128"
      />
      <g transform="rotate(16 37 30)" fill="currentColor" stroke="none">
        <path d="M37 17 C34 22 23 29 30 34 Q33 36 36 33 L33 40 H41 L38 33 Q42 36 45 33 C50 28 41 23 37 17" />
        <circle cx="27" cy="15" r="1.4" />
        <circle cx="48" cy="45" r="1.4" />
      </g>
    </svg>
  );
}
