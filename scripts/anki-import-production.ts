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

export function productionConfig(env: Record<string, string | undefined>) {
  const missing = PRODUCTION_VARIABLES.filter((name) => !env[name]?.trim());
  if (missing.length) {
    throw new ImportError(`Missing environment variables: ${missing.join(", ")}`);
  }
  const [urlValue, serviceRoleKey, accountId, accessKeyId, secretAccessKey] =
    PRODUCTION_VARIABLES.map((name) => env[name] ?? "");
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
  if (!/^[a-f0-9]{32}$/i.test(accountId)) {
    throw new ImportError("HIROIGO_R2_ACCOUNT_ID must be a Cloudflare account ID.");
  }
  return { url, serviceRoleKey, r2: { accountId, accessKeyId, secretAccessKey } };
}

export async function runConfirmedProductionImport({
  plan,
  prompt,
  input,
  write,
  dryRun,
}: {
  plan: () => Promise<void>;
  prompt: () => void;
  input: Readable;
  write: () => Promise<void>;
  dryRun?: boolean;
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
  if (answer !== "import") throw new ImportError("Production import aborted.");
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
