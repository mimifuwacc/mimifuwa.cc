import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const cliRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const source = join(cliRoot, "..", "web");
const destination = join(cliRoot, "web");
const sampleContent = join(cliRoot, "..", "sample-content");
const bundledSampleContent = join(cliRoot, "sample-content");

await rm(destination, { recursive: true, force: true });
await mkdir(destination, { recursive: true });
await cp(source, destination, {
  recursive: true,
  filter: (path) =>
    !relative(source, path)
      .split(sep)
      .some((part) =>
        [".git", ".void", ".cloudflare", "dist", "node_modules", "public/ox-content"].includes(
          part,
        ),
      ) && !path.endsWith(".void-wrangler.jsonc"),
});
await rm(bundledSampleContent, { recursive: true, force: true });
await cp(sampleContent, bundledSampleContent, { recursive: true });

const configPath = join(destination, "vite.config.ts");
const config = await readFile(configPath, "utf8");
await writeFile(configPath, config.replace('"../cli/dist/vite.js"', '"../dist/vite.js"'));
