import { spawnSync } from "node:child_process";

const token = process.env.CLOUDFLARE_API_TOKEN;
const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const required = process.env.DEPLOY_REQUIRED === "1";

if (!token || !accountId) {
  const message = "CLOUDFLARE_API_TOKEN or CLOUDFLARE_ACCOUNT_ID is not set.";
  if (required) {
    console.error(`Refusing to deploy: ${message}`);
    process.exit(1);
  }
  console.log(`Skipping Cloudflare deploy: ${message}`);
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
