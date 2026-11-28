import { access } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import process from "node:process";

const packageRoot = dirname(dirname(fileURLToPath(import.meta.url)));
try {
  await access(join(packageRoot, "dist/cli.js"));
} catch {
  const result = spawnSync("pnpm", ["run", "build"], {
    cwd: packageRoot,
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
