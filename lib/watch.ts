import { gameOrigin } from "./endpoints";
import type { View } from "./game";
// The socket delivers private per-seat snapshots. HTTP covers blocked or
// interrupted sockets, including browser wake-up after a long absence.
export function subscribe(
  code: string,
  key: string,
  accept: (v: View) => void,
  sync: () => void,
) {
  let socket: WebSocket | undefined,
    stopped = false,
    retry = 0,
    healthy = false,
    last = 0;
  let reconnection: number, heartbeat: number, backup: number;
  function connect() {
    if (stopped) return;
    const ws = (socket = new WebSocket(
      gameOrigin(location.origin).replace(/^http/, "ws") +
        "/api/live?room=" +
        code,
    ));
    last = Date.now();
    ws.onopen = () => ws.send(key);
    ws.onmessage = (e) => {
      if (stopped || socket !== ws) return;
      last = Date.now();
      if (e.data === "pong") return;
      healthy = true;
      retry = 0;
      accept(JSON.parse(e.data));
    };
    ws.onclose = () => {
      if (stopped || ws !== socket) return;
      healthy = false;
      sync();
      reconnection = window.setTimeout(
        connect,
        Math.min(30000, 500 * 2 ** Math.min(6, retry++)),
      );
    };
  }
  function wake() {
    if (document.hidden) return;
    sync();
    if (socket && Date.now() - last > 35000) socket.close();
  }
  heartbeat = window.setInterval(() => {
    if (!socket) return;
    if (Date.now() - last > 35000) socket.close();
    else if (socket.readyState === WebSocket.OPEN) socket.send("ping");
  }, 15000);
  backup = window.setInterval(() => {
    if (!healthy && !document.hidden) sync();
  }, 750);
  document.addEventListener("visibilitychange", wake);
  connect();
  return () => {
    stopped = true;
    clearTimeout(reconnection);
    clearInterval(heartbeat);
    clearInterval(backup);
    socket?.close();
    document.removeEventListener("visibilitychange", wake);
  };
}
