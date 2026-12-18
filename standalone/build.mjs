import { build } from "esbuild";
import { writeFile, copyFile } from "node:fs/promises";
const dir = "dist/standalone";
await build({
  entryPoints: ["standalone/main.tsx"],
  bundle: true,
  minify: true,
  outdir: dir,
  jsx: "automatic",
  external: ["/felt.svg"],
  define: { "process.env.NODE_ENV": '"production"' },
});
for (const name of ["felt.svg", "favicon.svg"])
  await copyFile("public/" + name, dir + "/" + name);
await writeFile(
  dir + "/index.html",
  '<!doctype html><html lang="en" data-live="ws"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sequence • Online multiplayer</title><link rel="icon" href="/favicon.svg"><link rel="stylesheet" href="/main.css"><div id="root"></div><script src="/main.js"></script></html>',
);
await writeFile(
  dir + "/_headers",
  "/*\n  Cache-Control: no-cache\n  Referrer-Policy: no-referrer\n",
);

// Expose only the public source revision so a deployment can be verified.
const revision = process.env.WORKERS_CI_COMMIT_SHA ?? process.env.VERCEL_GIT_COMMIT_SHA;
await writeFile(
  dir + "/version.json",
  JSON.stringify({ revision: /^[a-f0-9]{40}$/.test(revision ?? "") ? revision : null }),
);
