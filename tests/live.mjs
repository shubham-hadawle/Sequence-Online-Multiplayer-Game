import { legal } from "../lib/game.ts";
import assert from "node:assert/strict";
const url = process.argv[2];
const origins = [new URL(url).origin, new URL(process.argv[3] || url).origin];
if (origins[0] !== origins[1]) {
  const preflight = (origin) => fetch(new URL("/api/table", url), {
    method: "OPTIONS",
    headers: {
      Origin: origin,
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "content-type",
    },
  });
  const allowed = await preflight(origins[1]);
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get("access-control-allow-origin"), origins[1]);
  assert.match(allowed.headers.get("access-control-allow-methods"), /POST/);
  assert.match(allowed.headers.get("access-control-allow-headers"), /content-type/i);
  const denied = await preflight("https://unrelated.example");
  assert.equal(denied.headers.get("access-control-allow-origin"), null);
  const asset = await fetch(new URL("/main.js", origins[1]));
  assert.equal(asset.status, 200);
  assert.ok((await asset.text()).includes(origins[0]));
}
const keys = [crypto.randomUUID(), crypto.randomUUID()];
const views = [],
  sockets = [];
let code;
async function call(i, action, data = {}) {
  const r = await fetch(new URL("/api/table", url), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      Origin: origins[i],
    },
    body: JSON.stringify({
      code,
      name: "Test " + i,
      action,
      key: keys[i],
      ...data,
    }),
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(r.status, 200);
  if (origins[i] !== origins[0])
    assert.equal(r.headers.get("access-control-allow-origin"), origins[i]);
  return r.json();
}
async function waitFor(rev) {
  for (let n = 0; n < 250; n++) {
    if (views[0]?.rev === rev && views[1]?.rev === rev) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw Error("WebSocket timeout at " + rev);
}
try {
  const css = await (await fetch(new URL("/main.css", url))).text();
  assert(
    css.includes(".brand .credit{display:block;margin-top:2px;font:italic"),
  );
  code = (await call(0, "create")).code;
  const lobby = await call(1, "join");
  for (const [i, key] of keys.entries()) {
    const ws = new WebSocket(
      url.replace(/^http/, "ws") + "/api/live?room=" + code,
    );
    sockets.push(ws);
    ws.onopen = () => ws.send(key);
    ws.onmessage = ({ data }) => {
      const v = JSON.parse(data);
      assert.equal(v.players[v.me].name, "Test " + i);
      assert(!v.players.some((p) => p.hand || p.key));
      views[i] = v;
    };
  }
  await waitFor(lobby.rev);
  let game = await call(0, "start", { rev: lobby.rev, teams: 2 });
  await waitFor(game.rev);
  const times = [];
  for (let n = 0; n < 8; n++) {
    const id = game.turn,
      v = views[id];
    const m = v.hand.flatMap((c, slot) =>
      v.marks.flatMap((_, index) =>
        legal(v, id, c, index) ? [{ slot, index }] : [],
      ),
    )[0];
    const t = performance.now();
    game = await call(id, "move", { rev: v.rev, ...m });
    await waitFor(game.rev);
    times.push(Math.round(performance.now() - t));
    for (const seat of views) {
      assert.equal(seat.turn, game.turn);
      assert.deepEqual(seat.marks, game.marks);
    }
  }
  console.log(
    "Italic credit verified. Eight moves matched both boards. Round trips in ms:",
    times,
  );
  await call(0, "leave", { rev: game.rev });
  await call(1, "leave", { rev: game.rev + 1 });
} finally {
  for (const ws of sockets) ws.close();
}
