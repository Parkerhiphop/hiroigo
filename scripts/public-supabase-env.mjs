import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const URL_NAME = "NEXT_PUBLIC_SUPABASE_URL";
const KEY_NAME = "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY";

/**
 * Production Supabase URL and publishable key live in wrangler.jsonc.
 * vinext inlines NEXT_PUBLIC_* from process.env at `vite build`. Wrangler
 * runtime `vars` are not visible to that build, so the client bundle otherwise
 * compiles `process.env.NEXT_PUBLIC_*` as a property read on `{}`.
 */

export function readWranglerPublicSupabase(source) {
  const url = matchVar(source, URL_NAME);
  const key = matchVar(source, KEY_NAME);
  if (!url || !key) {
    throw new Error(
      "wrangler.jsonc vars must set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.",
    );
  }
  return { url, key };
}

export function dotenvFilesForMode(mode) {
  return [
    `.env.${mode}.local`,
    ...(mode === "test" ? [] : [".env.local"]),
    `.env.${mode}`,
    ".env",
  ];
}

/**
 * Same precedence as vinext: process.env, then dotenv files for the Vite mode,
 * then wrangler.jsonc. A layer that sets only one of the two names throws.
 */
export function resolveBuildPublicSupabase({ env, layers, wrangler }) {
  const fromEnv = pickPair(env, "the build environment");
  if (fromEnv) return fromEnv;
  for (const layer of layers) {
    const picked = pickPair(layer.values, layer.label);
    if (picked) return picked;
  }
  return wrangler;
}

export function loadBuildPublicSupabase({ root, env, mode, readFile }) {
  const read = readFile ?? ((filePath) => readFileSync(filePath, "utf8"));
  const layers = [];
  for (const name of dotenvFilesForMode(mode)) {
    const filePath = path.join(root, name);
    let text;
    try {
      text = read(filePath);
    } catch (error) {
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === "ENOENT"
      ) {
        continue;
      }
      throw error;
    }
    layers.push({ label: name, values: parseDotenv(String(text)) });
  }
  const wrangler = readWranglerPublicSupabase(
    String(read(path.join(root, "wrangler.jsonc"))),
  );
  return resolveBuildPublicSupabase({ env, layers, wrangler });
}

export function parseDotenv(content) {
  const parsed = {};
  for (const raw of content.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    parsed[match[1]] = unquote(match[2].trim());
  }
  return parsed;
}

export function collectJavaScript(dir) {
  const files = [];
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "ENOENT"
    ) {
      return files;
    }
    throw error;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...collectJavaScript(full));
    else if (entry.isFile() && entry.name.endsWith(".js"))
      files.push(readFileSync(full, "utf8"));
  }
  return files;
}

export function missingBuiltSupabaseConfig(sources, expected) {
  if (sources.length === 0) return ["client JavaScript"];
  const combined = sources.join("\n");
  const missing = [];
  if (!combined.includes(expected.url)) missing.push(URL_NAME);
  if (!combined.includes(expected.key)) missing.push(KEY_NAME);
  return missing;
}

function matchVar(source, name) {
  const match = new RegExp(`"${name}"\\s*:\\s*"([^"\\\\]*)"`).exec(source);
  return match?.[1] ?? "";
}

function pickPair(record, label) {
  const url = record?.[URL_NAME] ?? "";
  const key = record?.[KEY_NAME] ?? "";
  if (!url && !key) return null;
  if (!url || !key) {
    throw new Error(
      `${label} must set both NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.`,
    );
  }
  return { url, key };
}

function unquote(value) {
  if (
    (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
    (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
  ) {
    return value.slice(1, -1);
  }
  const comment = value.search(/\s+#/);
  return comment === -1 ? value : value.slice(0, comment).trim();
}
