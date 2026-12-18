export const vercelOrigin = "https://sequence-online-multiplayer-game.vercel.app";
export const workerOrigin = "https://sequence-shubhams-studio.shubhams-studio.workers.dev";

// Local development and independent Worker deployments stay same-origin.
export function gameOrigin(origin: string) {
  return origin === vercelOrigin ? workerOrigin : origin;
}
