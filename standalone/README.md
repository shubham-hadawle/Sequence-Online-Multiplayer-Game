# Standalone Sequence on Cloudflare Workers

[Play Sequence on Cloudflare](https://sequence-shubhams-studio.shubhams-studio.workers.dev)
Each room has its own SQLite-backed Durable Object. Server-side controls validate moves, push personalized snapshots over WebSockets, and expire rooms after 24 hours of inactivity. HTTP sync covers interrupted socket connections.

From the project root with Node 24 and npm installed, run `npm ci` if dependencies are missing. Build with `node standalone/build.mjs`. Run `npx wrangler dev -c standalone/wrangler.jsonc --local --port 8795` and test in a second terminal with `node --experimental-strip-types tests/http.mjs --ws`.

To deploy, authenticate with `npx wrangler login --scopes account:read user:read workers_scripts:write`, confirm the destination account is on Workers Free and check for conflicting script names. Run `npx wrangler deploy -c standalone/wrangler.jsonc`. Use the returned workers.dev URL. No custom domain, paid subscription, or API key in the client is needed.

Room codes and seats are specific to each deployment. Share the same game URL with all players. Cloudflare Free quotas apply and can interrupt service if exhausted.
