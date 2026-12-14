import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { BlockList, isIP } from "node:net";
import { createInterface } from "node:readline";
import type { Readable } from "node:stream";

const PRODUCTION_VARIABLES = [
  "HIROIGO_PROD_SUPABASE_URL",
  "HIROIGO_PROD_SUPABASE_SERVICE_ROLE_KEY",
  "HIROIGO_R2_ACCOUNT_ID",
  "HIROIGO_R2_ACCESS_KEY_ID",
  "HIROIGO_R2_SECRET_ACCESS_KEY",
] as const;

const localAddresses = new BlockList();
localAddresses.addSubnet("0.0.0.0", 8);
localAddresses.addSubnet("10.0.0.0", 8);
localAddresses.addSubnet("127.0.0.0", 8);
localAddresses.addSubnet("169.254.0.0", 16);
localAddresses.addSubnet("172.16.0.0", 12);
localAddresses.addSubnet("192.168.0.0", 16);
localAddresses.addAddress("::", "ipv6");
localAddresses.addAddress("::1", "ipv6");
localAddresses.addSubnet("fc00::", 7, "ipv6");
localAddresses.addSubnet("fe80::", 10, "ipv6");

function isLocalHost(hostname: string) {
  const host = hostname.replace(/\.$|^\[|\]$/g, "");
  const version = isIP(host);
  return version
    ? localAddresses.check(host, version === 6 ? "ipv6" : "ipv4")
    : /(?:^|\.)(?:localhost|local)$/.test(host) || !host.includes(".");
}

export function productionSupabaseConfig(env: Record<string, string | undefined>) {
  const missing = PRODUCTION_VARIABLES.slice(0, 2).filter((name) => !env[name]?.trim());
  if (missing.length) {
    throw new ImportError(`Missing environment variables: ${missing.join(", ")}`);
  }
  const urlValue = env.HIROIGO_PROD_SUPABASE_URL ?? "";
  const serviceRoleKey = env.HIROIGO_PROD_SUPABASE_SERVICE_ROLE_KEY ?? "";
  const url = URL.parse(urlValue);
  if (
    !urlValue.startsWith("https://") ||
    !url ||
    url.protocol !== "https:" ||
    isLocalHost(url.hostname) ||
    url.username ||
    url.password ||
    url.href !== url.origin + "/"
  ) {
    throw new ImportError("HIROIGO_PROD_SUPABASE_URL must be a non-local HTTPS origin.");
  }
  return { url, serviceRoleKey };
}

export function productionConfig(env: Record<string, string | undefined>) {
  const missing = PRODUCTION_VARIABLES.filter((name) => !env[name]?.trim());
  if (missing.length) {
    throw new ImportError(`Missing environment variables: ${missing.join(", ")}`);
  }
  const config = productionSupabaseConfig(env);
  const accountId = env.HIROIGO_R2_ACCOUNT_ID ?? "";
  const accessKeyId = env.HIROIGO_R2_ACCESS_KEY_ID ?? "";
  const secretAccessKey = env.HIROIGO_R2_SECRET_ACCESS_KEY ?? "";
  if (!/^[a-f0-9]{32}$/i.test(accountId)) {
    throw new ImportError("HIROIGO_R2_ACCOUNT_ID must be a Cloudflare account ID.");
  }
  return { ...config, r2: { accountId, accessKeyId, secretAccessKey } };
}

export async function runConfirmedProductionImport({
  plan,
  prompt,
  input,
  write,
  dryRun,
  abortMessage = "Production import aborted.",
}: {
  plan: () => Promise<void>;
  prompt: () => void;
  input: Readable;
  write: () => Promise<void>;
  dryRun?: boolean;
  abortMessage?: string;
}) {
  await plan();
  if (dryRun) return;
  prompt();

  let answer: string | undefined;
  const lines = createInterface({ input, crlfDelay: Infinity, terminal: false });
  try {
    for await (const line of lines) {
      answer = line;
      break;
    }
  } finally {
    lines.close();
  }
  if (answer !== "import") throw new ImportError(abortMessage);
  await write();
}

export class ImportError extends Error {}

export function redactDebug(
  text: string,
  env: Record<string, string | undefined>,
  adminKey?: string,
) {
  const replacement = "[redacted]";
  const values = new Set<string>();
  for (const value of [...Object.values(env), adminKey]) {
    if (value) values.add(value);
  }
  const productionValues = new Set(PRODUCTION_VARIABLES.map((name) => env[name]));
  const literals = [...values]
    .sort((a, b) => b.length - a.length)
    .map((value) => {
      const literal = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return value.length < 4 && !productionValues.has(value)
        ? `(?<![\\w])${literal}(?![\\w])`
        : literal;
    });

  const sanitized = literals.length
    ? text.replace(new RegExp(literals.join("|"), "g"), replacement)
    : text;

  return sanitized
    .replace(
      /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
      replacement,
    )
    .replace(/\bBearer\s+[A-Za-z0-9._~+\/=-]+/gi, `Bearer ${replacement}`)
    .replace(
      /\b((?:[\w-]*(?:key|token|secret|password)|authorization)["']?\s*[=:]\s*)(?:"[^"\r\n]*"|'[^'\r\n]*'|[^\s,;'"&]+)/gi,
      `$1${replacement}`,
    )
    .replace(/\/\/[^\s/@]+:[^\s/@]+@/g, `//${replacement}@`)
    .replace(/\beyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g, replacement)
    .replace(/\b(?:[A-Za-z0-9_-]{8,}\.){2,}[A-Za-z0-9_-]{8,}\b/g, replacement)
    .replace(
      /\b(?:sb_(?:secret|publishable)_[\w-]+|sk[-_][\w-]+|AIza[\w-]+|gh[pousr]_[\w-]+|xox[baprs]-[\w-]+|(?:AKIA|ASIA)[A-Z0-9]{16})\b/g,
      replacement,
    )
    .replace(/[A-Za-z0-9_+-]{32,}={0,2}/g, replacement);
}

export function localUrl(value: string) {
  const url = new URL(value);
  if (
    !["localhost", "127.0.0.1"].includes(url.hostname) ||
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/"
  ) {
    throw new ImportError(
      "Anki import requires a local Supabase URL (localhost or 127.0.0.1).",
    );
  }
  return url.origin;
}

export function localSupabaseConfig() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const configuredUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (configuredUrl) localUrl(configuredUrl);

  let key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  let url = configuredUrl;
  if (!key || !url) {
    let status: string;
    try {
      status = execFileSync("pnpm", ["exec", "supabase", "status", "-o", "env"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      });
    } catch {
      throw new ImportError(
        "Could not read local Supabase status. Start the local stack or supply its URL and service role key in the environment.",
      );
    }
    const env = new Map(
      [...status.matchAll(/^(\w+)="([^"]*)"$/gm)].map((match) => [match[1], match[2]]),
    );
    const statusUrl = env.get("API_URL");
    const normalize = (value: string) =>
      localUrl(value).replace("://localhost", "://127.0.0.1");
    if (!statusUrl || (url && normalize(url) !== normalize(statusUrl))) {
      throw new ImportError("The Supabase URL must match the local stack.");
    }
    url ??= statusUrl;
    key ??= env.get("SERVICE_ROLE_KEY") ?? env.get("SECRET_KEY");
  }
  if (!url || !key)
    throw new ImportError("Local Supabase URL and service role key are required.");
  return { origin: localUrl(url), serviceRoleKey: key };
}
