import { spawnSync } from "node:child_process";

for (const [app, env, output] of [
  ["api", "ApiEnv", "apps/api/worker-configuration.d.ts"],
  ["dump", "DumpEnv", "apps/dump/worker-configuration.d.ts"],
]) {
  const result = spawnSync(
    process.execPath,
    [
      "node_modules/wrangler/bin/wrangler.js",
      "types",
      "-c",
      `apps/${app}/wrangler.jsonc`,
      "--env-interface",
      env,
      "--include-runtime=false",
      output,
    ],
    { stdio: "inherit" },
  );
  if (result.status !== 0) process.exit(result.status ?? 1);
}
