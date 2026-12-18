# Sequence

Sequence is a real-time multiplayer card and board game where 2–12 players compete individually or in teams to connect five chips in a row.

**[Play Sequence on Cloudflare](https://sequence-shubhams-studio.shubhams-studio.workers.dev)** · **[Play on Vercel](https://sequence-online-multiplayer-game.vercel.app)** · *~ made by Shubham's Studio*

## Play with friends

1. Enter a display name and select **Create room**.
2. Choose **Copy invite** and send the link to your friends. They can also use **Join room** and enter the six-character room code.
3. Once everyone joins, arrange the seats so teammates alternate. With 6 or 12 players, the host can choose two or three teams.
4. Select **Start game**. On your turn, pick a card and choose one of the highlighted spaces on the 10 × 10 board.

Each player needs a separate device or browser profile. Tabs in the same profile share a seat. To reconnect, reopen the room link in the original browser. Rooms expire after 24 hours without a move or lobby change.

## Rules

A sequence is five chips of one color in a horizontal, vertical, or diagonal line. The four corners count for every color. Completed sequences are locked. Two sequences of the same color can share one space, so nine chips in a straight line also win a two-color game.

| Players | Format | Cards per player | Sequences to win |
| --- | --- | ---: | ---: |
| 2 | Individual | 7 | 2 |
| 3 | Individual | 6 | 1 |
| 4 | 2 teams | 6 | 2 |
| 6 | 2 or 3 teams | 5 | 2 or 1, respectively |
| 8 | 2 teams | 4 | 2 |
| 9 | 3 teams | 4 | 1 |
| 10 | 2 teams | 3 | 2 |
| 12 | 2 or 3 teams | 3 | 2 or 1, respectively |

- **Standard cards** let you place a chip on either open space matching the rank and suit.
- **Two-eyed Jacks (J♣, J♦)** let you place a chip on any open card space.
- **One-eyed Jacks (J♠, J♥)** remove one unlocked opponent chip. This ends your turn.
- **Dead cards** have both matching spaces occupied. You may exchange one before your normal move, once per turn.

The game draws replacement cards automatically and reshuffles the discards when the draw pile runs out.

## Run locally

Use Node.js 24 and npm. Run these commands from the repository root, where `package.json` lives. The local Cloudflare emulator runs without a Cloudflare login.

```sh
npm ci
npm run build:worker
npx wrangler dev --config wrangler.jsonc --local --ip 127.0.0.1 --port 8795
```

Open [the local game](http://127.0.0.1:8795/) in two browser profiles to play both sides. After changing the UI or styles, rerun `npm run build:worker` and refresh the page.

## Test

Run these checks in a second terminal. Only the multiplayer test requires the local server.

```sh
npx tsc --noEmit
node --experimental-strip-types tests/rules.mjs
node --experimental-strip-types tests/http.mjs --ws
```

The rules suite checks the board, card counts, Jacks, dead cards, and scoring, then simulates 300 games. The multiplayer suite plays through matches with 2, 3, 6, and 12 clients, checks private hands, and verifies that duplicate moves cannot both succeed.

## Vercel deployment

Pushes to `main` deploy the web client through the Vercel GitHub integration. [vercel.json](vercel.json) selects the Other preset, runs `npm run build:worker`, and publishes `dist/standalone`. The game uses Cloudflare for room state, HTTP actions, and WebSockets on both sites. Keep the Worker deployed. If either production domain changes, update [lib/endpoints.ts](lib/endpoints.ts) and redeploy both sites.

Check the two production origins together after both deployments finish.

```sh
node --experimental-strip-types tests/live.mjs https://sequence-shubhams-studio.shubhams-studio.workers.dev https://sequence-online-multiplayer-game.vercel.app
```

## Deploy to Cloudflare Workers

The live game uses a Worker for HTTP requests and one SQLite-backed Durable Object per room. The server validates moves and sends each player a personalized board and hand over WebSockets. If the connection drops, the browser falls back to HTTP while reconnecting.

### Automatic deployment

Cloudflare Workers Builds deploys pushes to `main` from [Sequence-Online-Multiplayer-Game](https://github.com/shubham-hadawle/Sequence-Online-Multiplayer-Game). To check or reconnect the integration, open **Workers & Pages → sequence-shubhams-studio → Settings → Builds** in Cloudflare.

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Non-production builds | Disabled |
| Root directory | `/` |
| Build command | `npm run build:worker` |
| Deploy command | `npx wrangler deploy --config wrangler.jsonc` |

After a successful build, compare the [live revision](https://sequence-shubhams-studio.shubhams-studio.workers.dev/version.json) with `git rev-parse origin/main` after fetching. A manual build without a CI commit sets the revision to `null`.

Workers Free includes [3,000 build minutes per month](https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/) across the account. Keep the account on Free to avoid paid overages.

### Manual deployment

1. Check the Worker name in [wrangler.jsonc](wrangler.jsonc). Change it if you want a separate deployment.
2. Sign in and verify the destination account. For a new account, set up a `workers.dev` subdomain in the Cloudflare dashboard if prompted.
3. Build the browser assets and deploy the Worker.

```sh
npx wrangler login --scopes account:read user:read workers_scripts:write
npx wrangler whoami
npm run build:worker
npx wrangler deploy --config wrangler.jsonc
```

To verify the live game, run the command below. For your own deployment, use the URL Wrangler prints. The test creates a temporary room, plays eight moves over two WebSocket connections, checks both boards, and leaves the room.

```sh
node --experimental-strip-types tests/live.mjs https://sequence-shubhams-studio.shubhams-studio.workers.dev
```

Check your account's [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and [Durable Objects quotas](https://developers.cloudflare.com/durable-objects/platform/pricing/) before sharing the game widely.

## Code map

| Path | Responsibility |
| --- | --- |
| [app/page.tsx](app/page.tsx) | Lobby, player controls, hands, and turn updates |
| [app/board.tsx](app/board.tsx) | Board, cards, chips, and legal move highlights |
| [app/globals.css](app/globals.css) | Responsive dark green and gold theme |
| [lib/game.ts](lib/game.ts) | Board layout, deck, legal moves, scoring, and private player views |
| [lib/table.ts](lib/table.ts) | Room membership, host actions, and turn validation |
| [lib/watch.ts](lib/watch.ts) | WebSocket subscription and reconnection |
| [standalone/worker.ts](standalone/worker.ts) | Cloudflare request routing, room storage, and live updates |
| [tests/](tests/) | Rules, local multiplayer, and deployment checks |
