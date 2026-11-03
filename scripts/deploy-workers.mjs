import { spawnSync } from "node:child_process";

const token = process.env.CLOUDFLARE_API_TOKEN;
const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;

if (!token || !accountId) {
  console.log(
    "Skipping Cloudflare deploy: CLOUDFLARE_API_TOKEN or CLOUDFLARE_ACCOUNT_ID is not set.",
  );
  process.exit(0);
}

const build = spawnSync("pnpm", ["build:vinext"], { stdio: "inherit" });
if (build.status !== 0) process.exit(build.status ?? 1);

const deploy = spawnSync(
  "pnpm",
  ["exec", "wrangler", "deploy", "--config", "dist/server/wrangler.json"],
  { stdio: "inherit" },
);
process.exit(deploy.status ?? 1);
