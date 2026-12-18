export const board = `
* TS QS KS AS 2D 3D 4D 5D *
9S TH 9H 8H 7H 6H 5H 4H 3H 6D
8S QH 7D 8D 9D TD QD KD 2H 7D
7S KH 6D 2C AH KH QH AD 2C 8D
6S AH 5D 3C 4H 3H TH AC 3C 9D
5S 2S 4D 4C 5H 2H 9H KC 4C TD
4S 3S 3D 5C 6H 7H 8H QC 5C QD
3S 4S 2D 6C 7C 8C 9C TC 6C KD
2S 5S AS KS QS TS 9S 8S 7C AD
* 6S 7S 8C 9C TC QC KC AC *
`
  .trim()
  .split(/\s+/);
export const deals: Record<number, number> = {
  2: 7,
  3: 6,
  4: 6,
  6: 5,
  8: 4,
  9: 4,
  10: 3,
  12: 3,
};
export const colors = ["Blue", "Green", "Red"];
export const stock = [50, 50, 35];
export const deck = Array.from("SHDC").flatMap((s) =>
  Array.from("A23456789TJQK", (r) => r + s),
);
export function teamsFor(n: number) {
  return [2, 3].filter((t) => deals[n] && n % t === 0);
}
export type Seat = {
  name: string;
  key: string;
  hand: string[];
  pile: string[];
};
export function empty() {
  return {
    players: [] as Seat[],
    phase: "lobby" as "lobby" | "game" | "over",
    turn: 0,
    teams: 2,
    marks: board.map(() => -1),
    lines: [[], [], []] as number[][][],
    draw: [] as string[],
    exchanged: false,
    last: -1,
    log: [] as string[],
    winner: -1,
    passes: 0,
  };
}
export type Game = ReturnType<typeof empty>;
export type View = Omit<Game, "players" | "draw"> & {
  players: { name: string; count: number; top?: string }[];
  remaining: number;
  hand: string[];
  me: number;
  rev: number;
  code: string;
};
export function expose(g: Game, me: number, rev: number, code: string): View {
  const { players, draw, ...state } = g;
  return {
    ...state,
    me,
    code,
    rev,
    hand: players[me].hand,
    remaining: draw.length,
    players: players.map((p) => ({
      name: p.name,
      count: p.hand.length,
      top: p.pile.at(-1),
    })),
  };
}
export function kind(c: string) {
  return c[0] !== "J"
    ? "normal"
    : c[1] === "H" || c[1] === "S"
      ? "remove"
      : "wild";
}
export function dead(g: Pick<Game, "marks">, c: string) {
  return (
    kind(c) === "normal" && !board.some((b, i) => b === c && g.marks[i] < 0)
  );
}
export function legal(
  g: Pick<Game, "marks" | "lines">,
  t: number,
  c: string,
  i: number,
) {
  if (!Number.isInteger(i) || !board[i] || board[i] === "*") return false;
  const m = g.marks[i];
  if (kind(c) === "remove")
    return m >= 0 && m !== t && !g.lines[m].some((l) => l.includes(i));
  return (
    m < 0 &&
    (kind(c) === "wild" || board[i] === c) &&
    g.marks.filter((x) => x === t).length < stock[t]
  );
}
function shuffle(a: string[]) {
  const draws = crypto.getRandomValues(new Uint32Array(a.length));
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor((draws[i] / 4294967296) * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export function start(g: Game, teams: number) {
  const n = g.players.length;
  if (!teamsFor(n).includes(teams))
    throw Error("Select a valid team count for these players.");
  const players = g.players;
  Object.assign(g, empty(), {
    players,
    teams,
    phase: "game",
    turn: Math.floor(Math.random() * n),
    draw: shuffle([...deck, ...deck]),
  });
  for (const p of players) {
    p.hand = g.draw.splice(0, deals[n]);
    p.pile = [];
  }
  g.log = [players[g.turn].name + " goes first."];
}
export const paths: number[][] = [];
for (let y = 0; y < 10; y++)
  for (let x = 0; x < 10; x++)
    for (const [dx, dy] of [
      [1, 0],
      [0, 1],
      [1, 1],
      [-1, 1],
    ]) {
      if (x + 4 * dx < 0 || x + 4 * dx > 9 || y + 4 * dy > 9) continue;
      paths.push(
        Array.from({ length: 5 }, (_, k) => (y + k * dy) * 10 + x + k * dx),
      );
    }
function compatible(a: number[], b: number[]) {
  return a.filter((i) => b.includes(i)).length <= 1;
}
export function score(g: Game, t: number, i: number) {
  const locked = g.lines[t];
  // A nine-space run may extend an existing sequence at both ends.
  if (g.teams === 2 && locked.length === 1) {
    const old = locked[0],
      step = old[1] - old[0];
    for (const left of paths) {
      if (left[1] - left[0] !== step) continue;
      const right = paths.find((l) => l[0] === left[4] && l[1] - l[0] === step);
      if (!right) continue;
      const run = [...left, ...right.slice(1)];
      if (
        run.includes(i) &&
        old.every((j) => run.includes(j)) &&
        run.every((j) => board[j] === "*" || g.marks[j] === t)
      ) {
        g.lines[t] = [left, right];
        g.phase = "over";
        g.winner = t;
        return;
      }
    }
  }
  const options = paths.filter(
    (l) =>
      l.includes(i) &&
      l.every((j) => board[j] === "*" || g.marks[j] === t) &&
      locked.every((old) => compatible(old, l)),
  );
  if (!options.length) return;
  const goal = g.teams === 2 ? 2 : 1;
  const first =
    options.find((a) => options.some((b) => compatible(a, b))) || options[0];
  locked.push(first);
  const second = options.find((a) => compatible(a, first));
  if (second && locked.length < goal) locked.push(second);
  if (locked.length >= goal) {
    g.phase = "over";
    g.winner = t;
  }
}
export function canPlay(
  g: Pick<Game, "marks" | "lines">,
  hand: string[],
  t: number,
) {
  return hand.some((c) => board.some((_, i) => legal(g, t, c, i)));
}
export function play(
  g: Game,
  me: number,
  action: string,
  slot: number,
  i: number,
) {
  if (g.phase !== "game" || g.turn !== me) throw Error("Wait for your turn.");
  const p = g.players[me],
    t = me % g.teams,
    c = p.hand[slot];
  let msg = p.name;
  if (action === "pass") {
    if (
      canPlay(g, p.hand, t) ||
      (!g.exchanged && p.hand.some((a) => dead(g, a)))
    )
      throw Error("You still have a move.");
    if (++g.passes >= g.players.length) g.phase = "over";
    msg += " passed.";
  } else {
    if (!Number.isInteger(slot) || !c) throw Error("Select a card.");
    const label =
      (c[0] === "T" ? "10" : c[0]) + "♠♥♦♣"["SHDC".indexOf(c[1])];
    if (action === "trade") {
      if (g.exchanged || !dead(g, c))
        throw Error("Only one dead card can be exchanged per turn.");
      g.exchanged = true;
      msg += " exchanged a dead " + label + ".";
    } else {
      if (action !== "move" || !legal(g, t, c, i))
        throw Error("That space is unavailable.");
      const remove = kind(c) === "remove";
      g.marks[i] = remove ? -1 : t;
      g.last = i;
      msg += " played " + label + (remove ? " to remove a chip." : ".");
      const before = g.lines[t].length;
      if (!remove) score(g, t, i);
      if (g.lines[t].length > before) msg += " Sequence!";
    }
    g.passes = 0;
    p.pile.push(c);
    if (!g.draw.length) {
      g.draw = shuffle(g.players.flatMap((s) => s.pile.splice(0)));
    }
    p.hand[slot] = g.draw.pop()!;
  }
  g.log = [msg, ...g.log].slice(0, 24);
  if (
    action === "move" &&
    g.phase === "game" &&
    board.every((b, j) => b === "*" || g.marks[j] >= 0) &&
    !g.players.some((s, j) => canPlay(g, s.hand, j % g.teams))
  )
    g.phase = "over";
  if (action !== "trade" && g.phase === "game") {
    g.exchanged = false;
    g.turn = (me + 1) % g.players.length;
  }
}
