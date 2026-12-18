import { vercelOrigin } from "../lib/endpoints";
import { DurableObject } from "cloudflare:workers";
import { applyAction, type Input } from "../lib/table";
import { empty, expose, type Game } from "../lib/game";
type Bindings = { ROOMS: DurableObjectNamespace<Room> };
type RecordState = { game: Game; rev: number; code: string; expires: number };
function error(message: string) {
  return Response.json({ error: message }, { status: 400 });
}
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export default {
  async fetch(req: Request, env: Bindings) {
    const url = new URL(req.url);
    const origin = req.headers.get("Origin");
    if (origin && origin !== url.origin && origin !== vercelOrigin)
      return error("Invalid origin.");
    if (
      url.pathname === "/api/live" &&
      req.headers.get("Upgrade") === "websocket"
    ) {
      const code = url.searchParams.get("room") || "";
      if (!/^[A-Z2-9]{6}$/.test(code)) return error("Invalid room.");
      return env.ROOMS.getByName(code).fetch(req);
    }
    if (url.pathname !== "/api/table") return error("Invalid request.");
    if (origin !== vercelOrigin) return handleTable(req, env);

    const headers = {
      "Access-Control-Allow-Origin": vercelOrigin,
      "Vary": "Origin",
      "Cache-Control": "no-store",
    };
    if (req.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          ...headers,
          "Access-Control-Allow-Methods": "POST",
          "Access-Control-Allow-Headers": "Content-Type",
          "Access-Control-Max-Age": "7200",
        },
      });
    }
    const response = await handleTable(req, env);
    const result = new Response(response.body, response);
    for (const [name, value] of Object.entries(headers)) result.headers.set(name, value);
    return result;
  },
};

async function handleTable(req: Request, env: Bindings) {
  if (
    req.method !== "POST" ||
    !req.headers.get("content-type")?.startsWith("application/json")
  )
    return error("Invalid request.");
  const input = (await req.json().catch(() => null)) as Input;
  if (
    !input ||
    typeof input.key !== "string" ||
    !/^[a-f0-9-]{36}$/.test(input.key)
  )
    return error("Invalid session.");
  if (input.action === "create")
    input.code = Array.from(
      crypto.getRandomValues(new Uint8Array(6)),
      (v) => alphabet[v % 32],
    ).join("");
  if (typeof input.code !== "string" || !/^[A-Z2-9]{6}$/.test(input.code))
    return error("Enter a six-character room code.");
  return env.ROOMS.getByName(input.code).fetch(
    new Request(req.url, { method: "POST", body: JSON.stringify(input) }),
  );
}

export class Room extends DurableObject<Bindings> {
  private state(): RecordState | undefined {
    const value = this.ctx.storage.kv.get<RecordState>("room");
    return value && value.expires > Date.now() ? value : undefined;
  }
  async fetch(req: Request) {
    if (req.headers.get("Upgrade") === "websocket") {
      if (!this.state() || this.ctx.getWebSockets().length >= 36)
        return error("Room unavailable.");
      const [client, server] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server);
      this.ctx.setWebSocketAutoResponse(
        new WebSocketRequestResponsePair("ping", "pong"),
      );
      return new Response(null, { status: 101, webSocket: client });
    }
    const data = (await req.json()) as Input;
    // Synchronous SQLite access serializes revision checks and changes in one turn.
    const old = this.state();
    if (data.action === "create" ? !!old : !old)
      return error(old ? "Please retry." : "Room not found or expired.");
    const game = old?.game ?? empty(),
      rev = old?.rev ?? 0;
    if (
      data.action === "sync" &&
      data.rev === rev &&
      game.players.some((p) => p.key === data.key)
    )
      return new Response(null, { status: 204 });
    const me = applyAction(game, data, rev, data.code);
    if (typeof me !== "number") return me;
    const next = {
      game,
      code: data.code,
      rev: rev + 1,
      expires: Date.now() + 86400000,
    };
    this.ctx.storage.kv.put("room", next);
    const alarm = this.ctx.storage.setAlarm(next.expires);
    for (const ws of this.ctx.getWebSockets()) {
      const key = ws.deserializeAttachment();
      if (key) this.notify(ws, key, next);
    }
    await alarm;
    return Response.json(
      data.action === "leave"
        ? { left: true }
        : expose(game, me, next.rev, next.code),
    );
  }
  private notify(ws: WebSocket, key: string, r: RecordState) {
    const seat = r.game.players.findIndex((p) => p.key === key);
    try {
      if (seat < 0) {
        ws.close(4001, "Seat unavailable");
        return;
      }
      ws.send(JSON.stringify(expose(r.game, seat, r.rev, r.code)));
    } catch {
      /* Disconnected clients recover by fetching the latest snapshot. */
    }
  }
  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    const r = this.state();
    if (
      !r ||
      typeof message !== "string" ||
      message.length !== 36 ||
      ws.deserializeAttachment()
    )
      return ws.close(4001, "Invalid session");
    if (!r.game.players.some((p) => p.key === message))
      return ws.close(4001, "Invalid session");
    ws.serializeAttachment(message);
    this.notify(ws, message, r);
  }
  async alarm() {
    const r = this.state();
    if (r) return this.ctx.storage.setAlarm(r.expires);
    this.ctx.storage.kv.delete("room");
    for (const ws of this.ctx.getWebSockets()) ws.close(4001, "Room expired");
  }
}
