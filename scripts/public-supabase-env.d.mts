export type PublicSupabaseEnv = {
  url: string;
  key: string;
};

export function readWranglerPublicSupabase(source: string): PublicSupabaseEnv;

export function dotenvFilesForMode(mode: string): string[];

export function resolveBuildPublicSupabase(input: {
  env: Record<string, string | undefined>;
  layers: { label: string; values: Record<string, string> }[];
  wrangler: PublicSupabaseEnv;
}): PublicSupabaseEnv;

export function loadBuildPublicSupabase(input: {
  root: string;
  env: Record<string, string | undefined>;
  mode: string;
  readFile?: (filePath: string) => string;
}): PublicSupabaseEnv;

export function parseDotenv(content: string): Record<string, string>;

export function collectJavaScript(dir: string): string[];

export function missingBuiltSupabaseConfig(
  sources: string[],
  expected: PublicSupabaseEnv,
): string[];
