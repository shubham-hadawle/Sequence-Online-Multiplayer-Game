import { env } from "cloudflare:workers";
import { empty, expose, type Game } from "../../../lib/game";
import { applyAction, type Input } from "../../../lib/table";
function fail(error: string) {
  return Response.json({ error }, { status: 400 });
}
export async function POST(req: Request) {
  if (!req.headers.get("content-type")?.startsWith("application/json"))
    return fail("Invalid request.");
  const input = (await req.json().catch(() => null)) as Input;
  if (
    !input ||
    typeof input.key !== "string" ||
    !/^[a-f0-9-]{36}$/.test(input.key)
  )
    return fail("Invalid session.");
  const { action, key, rev } = input;
  const db = env.DB!,
    now = Date.now(),
    ttl = now - 86400000;
  const create = action === "create";
  const code = create
    ? Array.from(
        crypto.getRandomValues(new Uint8Array(6)),
        (v) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[v % 32],
      ).join("")
    : input.code;
  if (typeof code !== "string" || !/^[A-Z2-9]{6}$/.test(code))
    return fail("Enter a six-character room code.");
  if (create)
    await db.prepare("delete from rooms where updated < ?").bind(ttl).run();
  for (let retry = 0; retry < 5; retry++) {
    const read = () =>
      db
        .prepare("select rev,body from rooms where code=? and updated>?")
        .bind(code, ttl)
        .first<{ rev: number; body: string }>();
    let row = create ? null : await read();
    // Only a seated, waiting player may hold a request. Bound both its
    // lifetime and the number of D1 calls even if the client disconnects.
    if (action === "sync" && input.wait === true && row && row.rev === rev) {
      const current: Game = JSON.parse(row.body);
      const seat = current.players.findIndex((p) => p.key === key);
      if (seat < 0) return fail("Your seat is no longer in this room.");
      if (current.phase === "game" && seat !== current.turn) {
        const check = db
          .prepare("select rev from rooms where code=?")
          .bind(code);
        for (let i = 0; i < 30 && Date.now() - now < 4300; i++) {
          if (req.signal.aborted) break;
          await new Promise((resolve) => setTimeout(resolve, 110));
          if (req.signal.aborted) break;
          const latest = await check.first<number>("rev");
          if (latest !== rev) {
            row = await read();
            break;
          }
        }
      }
    }
    if (!row && !create) return fail("Room not found or expired.");
    if (row && action === "sync" && row.rev === rev)
      return new Response(null, { status: 204 });
    const g: Game = row ? JSON.parse(row.body) : empty(),
      v = row?.rev || 0;
    const me = applyAction(g, input, v, code);
    if (typeof me !== "number") return me;
    const result = await (
      create
        ? db
            .prepare(
              "insert or ignore into rooms(code,rev,body,updated) values(?,1,?,?)",
            )
            .bind(code, JSON.stringify(g), now)
        : db
            .prepare(
              "update rooms set body=?,updated=?,rev=rev+1 where code=? and rev=?",
            )
            .bind(JSON.stringify(g), now, code, v)
    ).run();
    if (result.meta.changes)
      return action === "leave"
        ? Response.json({ left: true })
        : Response.json(expose(g, me, v + 1, code));
    if (action !== "join") break;
  }
  return fail("Table updated. Please retry.");
}
