import assert from "node:assert/strict";
import {
  empty,
  start,
  board,
  deck,
  play,
  legal,
  dead,
  score,
  expose,
  deals,
  teamsFor,
  paths,
} from "../lib/game.ts";
assert.equal(board.length, 100);
assert.equal(paths.length, 192);
for (const c of deck)
  assert.equal(board.filter((x) => x === c).length, c[0] === "J" ? 0 : 2);
function setup(n = 2, t = 2) {
  const g = empty();
  g.players = Array.from({ length: n }, (_, i) => ({
    name: "P" + i,
    key: crypto.randomUUID(),
    hand: [],
    pile: [],
  }));
  start(g, t);
  g.turn = 0;
  return g;
}
for (const l of paths) {
  const g = setup();
  for (const i of l) if (board[i] !== "*") g.marks[i] = 0;
  score(g, 0, l[2]);
  assert.equal(g.lines[0].length, 1);
  assert(!legal(g, 1, "JS", l[2]));
}
for (const last of [44, 48, 40]) {
  const g = setup();
  for (let i = 40; i <= 48; i++)
    if (i !== last) {
      g.marks[i] = 0;
      score(g, 0, i);
    }
  g.marks[last] = 0;
  score(g, 0, last);
  assert.equal(g.winner, 0);
}
{
  const g = setup();
  for (const i of [22, 23, 24, 25, 26, 4, 14, 34, 44]) {
    g.marks[i] = 1;
    score(g, 1, i);
  }
  assert.equal(g.winner, 1);
}
{
  const g = setup();
  g.players[0].hand = ["JD", "JH", "AS", "KS"];
  assert(!legal(g, 0, "JC", 0));
  g.marks[3] = 1;
  g.marks[4] = 0;
  assert(!legal(g, 0, "JS", 4));
  play(g, 0, "move", 1, 3);
  assert.equal(g.turn, 1);
  assert.equal(g.marks[3], -1);
  g.players[1].hand = ["JC", "AS", "KS"];
  play(g, 1, "move", 0, 3);
  assert.equal(g.marks[3], 1);
  g.marks[82] = 1;
  g.marks[83] = 1;
  assert(dead(g, "AS"));
  assert(dead(g, "KS"));
  play(g, 0, "trade", 2, 0);
  assert.equal(g.turn, 0);
  assert.throws(() => play(g, 0, "trade", 3, 0));
}
for (const n of Object.keys(deals).map(Number))
  for (const t of teamsFor(n)) {
    let draws = 0;
    for (let game = 0; game < 30; game++) {
      const g = setup(n, t);
      assert(g.players.every((p) => p.hand.length === deals[n]));
      assert.deepEqual(
        [...g.draw, ...g.players.flatMap((p) => p.hand)].sort(),
        [...deck, ...deck].sort(),
      );
      for (let k = 0; k < 500 && g.phase === "game"; k++) {
        const me = g.turn,
          p = g.players[me],
          team = me % t;
        const slot = p.hand.findIndex((c) => dead(g, c));
        if (slot !== -1 && !g.exchanged) {
          play(g, me, "trade", slot, 0);
          continue;
        }
        const moves = p.hand.flatMap((c, s) =>
          board.flatMap((_, i) => (legal(g, team, c, i) ? [[s, i]] : [])),
        );
        if (moves.length)
          play(
            g,
            me,
            "move",
            ...moves[Math.floor(Math.random() * moves.length)],
          );
        else play(g, me, "pass", 0, 0);
        assert.equal(
          g.draw.length +
            g.players.reduce((a, p) => a + p.hand.length + p.pile.length, 0),
          104,
        );
      }
      assert.equal(g.phase, "over");
      if (g.winner < 0) draws++;
      else assert.equal(g.lines[g.winner].length, t === 2 ? 2 : 1);
      assert(
        !JSON.stringify(expose(g, 0, 1, "ABC123")).includes(g.players[1].key),
      );
    }
    console.log(n, "players", t, "teams 30 completed, draws", draws);
  }
