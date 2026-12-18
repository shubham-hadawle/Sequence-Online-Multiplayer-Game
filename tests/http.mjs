import { legal, dead } from "../lib/game.ts";
import assert from "node:assert/strict";
const url = "http://127.0.0.1:8795/";
assert.equal((await fetch(url)).status, 200);
for (const size of [2, 3, 6, 12]) {
  const keys = Array.from({ length: size }, () => crypto.randomUUID());
  let code, rev;
  async function call(i, action, data = {}) {
    const r = await fetch(url + "api/table", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action,
        key: keys[i],
        name: "Player" + i,
        code,
        rev,
        ...data,
      }),
    });
    if (r.status === 204) return null;
    const v = await r.json();
    assert(!v.players?.some((p) => p.hand || p.key));
    return v;
  }
  function liveUpdate(other) {
    if (!process.argv.includes("--ws"))
      return call(other, "sync", { wait: true });
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(
        url.replace("http:", "ws:") + "api/live?room=" + code,
      );
      const timer = setTimeout(() => reject(Error("Socket timeout")), 5000);
      ws.onopen = () => ws.send(keys[other]);
      ws.onmessage = ({ data }) => {
        const view = JSON.parse(data);
        assert(!view.players.some((p) => p.hand || p.key));
        if (view.rev === rev) return;
        clearTimeout(timer);
        ws.close();
        resolve(view);
      };
      ws.onerror = () => reject(Error("Upgrade failed"));
    });
  }
  let state = await call(0, "create");
  code = state.code;
  for (let i = 1; i < size; i += 3) {
    const all = await Promise.all(
      keys.slice(i, i + 3).map((_, j) => call(i + j, "join")),
    );
    assert(all.every((v) => !v.error));
  }
  state = await call(0, "sync");
  rev = state.rev;
  assert.equal(state.players.length, size);
  assert((await call(1, "start", { teams: 2 })).error);
  const teams = size === 2 ? 2 : 3;
  if (size > 3) {
    state = await call(0, "teams", { teams });
    rev = state.rev;
    assert.equal((await call(1, "sync", { rev: 0 })).teams, 3);
  }
  state = await call(0, "start", { teams });
  rev = state.rev;
  assert.equal(await call(1, "sync"), null);
  const seats = state.players.map((p) => Number(p.name.slice(6)));
  assert(
    (await call(seats[(state.turn + 1) % size], "move", { slot: 0, index: 1 }))
      .error,
  );
  for (let k = 0; k < 300 && state.phase === "game"; k++) {
    const id = seats[state.turn];
    state = await call(id, "sync", { rev: 0 });
    const moves = state.hand.flatMap((c, slot) =>
      state.marks.flatMap((_, index) =>
        legal(state, state.turn % teams, c, index) ? [{ slot, index }] : [],
      ),
    );
    if (!k && moves.length) {
      // Already-open requests should deliver the same revision to every seat.
      const waiting = seats
        .filter((other) => other !== id)
        .map((other) =>
          liveUpdate(other).then((view) => ({
            view,
            time: performance.now(),
            other,
          })),
        );
      await new Promise((resolve) => setTimeout(resolve, 300));
      const began = performance.now();
      const pair = await Promise.all([
        call(id, "move", moves[0]),
        call(id, "move", moves[0]),
      ]);
      assert.equal(pair.filter((r) => r.error).length, 1);
      state = pair.find((r) => !r.error);
      const updates = await Promise.all(waiting);
      for (const { view, other } of updates) {
        assert.equal(view.rev, state.rev);
        assert.equal(view.me, seats.indexOf(other));
        assert.equal(view.turn, state.turn);
        assert.deepEqual(view.marks, state.marks);
        assert.deepEqual(
          view.hand,
          (await call(other, "sync", { rev: 0 })).hand,
        );
      }
      console.log(
        size,
        "seats, slowest update",
        Math.round(Math.max(...updates.map((r) => r.time)) - began),
        "ms",
      );
    } else if (moves.length) state = await call(id, "move", moves[0]);
    else {
      const slot = state.hand.findIndex((c) => dead(state, c));
      state = await call(id, slot >= 0 && !state.exchanged ? "trade" : "pass", {
        slot,
      });
    }
    assert(!state.error, state.error);
    rev = state.rev;
  }
  assert.equal(state.phase, "over");
  assert.equal((await call(0, "start", { teams })).phase, "game");
  console.log(size, "clients completed", rev);
}
