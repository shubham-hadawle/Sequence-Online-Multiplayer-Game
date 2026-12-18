import { empty, expose, start, play, type Game } from "./game";
export type Input = {
  key: string;
  name: string;
  code: string;
  action: string;
  rev: number;
  teams: number;
  slot: number;
  wait?: boolean;
  index: number;
};
function fail(error: string) {
  return Response.json({ error }, { status: 400 });
}

export function applyAction(g: Game, input: Input, v: number, code: string) {
  const { action, key, name, rev, teams, index, slot } = input,
    create = action === "create";
  let me = g.players.findIndex((p) => p.key === key);
  if (me >= 0 && (action === "sync" || action === "join"))
    return Response.json(expose(g, me, v, code));
  if (action === "join" || create) {
    if (!create && !g.players.length) return fail("This room is closed.");
    if (g.phase !== "lobby")
      return fail(
        "This game has started. Ask the host to return to the lobby.",
      );
    if (g.players.length >= 12) return fail("Room full.");
    if (typeof name !== "string" || !name.trim() || name.length > 16)
      return fail("Enter a name up to 16 characters.");
    if (
      g.players.some((p) => p.name.toLowerCase() === name.trim().toLowerCase())
    )
      return fail("That name is already in use.");
    me = g.players.push({ name: name.trim(), key, hand: [], pile: [] }) - 1;
  } else {
    if (me < 0) return fail("Your seat is no longer in this room.");
    if (v !== rev) return fail("The table changed. Try again.");
    try {
      if (
        action === "leave" ||
        (me === 0 &&
          action === "remove" &&
          g.phase === "lobby" &&
          Number.isInteger(index) &&
          index > 0 &&
          g.players[index])
      ) {
        g.players.splice(action === "leave" ? me : index, 1);
        Object.assign(g, empty(), {
          players: g.players.map(({ key, name }) => ({
            key,
            name,
            hand: [],
            pile: [],
          })),
        });
      } else if (
        me === 0 &&
        action === "reorder" &&
        g.phase === "lobby" &&
        Number.isInteger(index) &&
        index > 1 &&
        g.players[index]
      ) {
        [g.players[index - 1], g.players[index]] = [
          g.players[index],
          g.players[index - 1],
        ];
      } else if (me === 0 && action === "reset") {
        const players = g.players.map(({ key, name }) => ({
          key,
          name,
          hand: [],
          pile: [],
        }));
        Object.assign(g, empty(), { players });
      } else if (
        me === 0 &&
        action === "teams" &&
        g.phase === "lobby" &&
        [2, 3].includes(teams)
      )
        g.teams = teams;
      else if (me === 0 && action === "start" && g.phase !== "game")
        start(g, teams);
      else if (["trade", "move", "pass"].includes(action))
        play(g, me, action, slot, index);
      else return fail("Action unavailable.");
    } catch (e) {
      return fail((e as Error).message);
    }
  }
  return me;
}
