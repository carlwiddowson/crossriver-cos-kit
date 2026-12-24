#!/usr/bin/env node
// Builds the static GitHub Pages export into apps/demo/out.
// The Next.js API routes and the force-dynamic home page need a Node server,
// so for this build only they are swapped out temporarily and restored after.
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const demoDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const apiDir = path.join(demoDir, "src/app/api");
const stashDir = path.join(demoDir, ".api-stash");
const pageFile = path.join(demoDir, "src/app/page.tsx");
const originalPage = readFileSync(pageFile, "utf8");

function restore() {
  if (existsSync(stashDir)) {
    if (existsSync(apiDir)) rmSync(apiDir, { recursive: true });
    renameSync(stashDir, apiDir);
  }
  writeFileSync(pageFile, originalPage);
}

let code = 1;
try {
  if (existsSync(stashDir)) rmSync(stashDir, { recursive: true });
  renameSync(apiDir, stashDir);
  writeFileSync(
    pageFile,
    originalPage.replace('export const dynamic = "force-dynamic";', 'export const dynamic = "force-static";')
  );
  rmSync(path.join(demoDir, "out"), { recursive: true, force: true });
  rmSync(path.join(demoDir, ".next-pages"), { recursive: true, force: true });
  const res = spawnSync("npx", ["next", "build"], {
    cwd: demoDir,
    stdio: "inherit",
    env: { ...process.env, STATIC_EXPORT: "1" },
  });
  code = res.status ?? 1;
  if (code === 0) {
    // With a custom distDir, Next writes the export into that directory.
    const exportDir = path.join(demoDir, ".next-pages");
    const outDir = path.join(demoDir, "out");
    mkdirSync(outDir, { recursive: true });
    for (const name of ["index.html", "index.txt", "404.html", "404", "icon.svg", "_next"]) {
      if (existsSync(path.join(exportDir, name))) {
        cpSync(path.join(exportDir, name), path.join(outDir, name), { recursive: true });
      }
    }
    writeFileSync(path.join(outDir, ".nojekyll"), "");
  }
} finally {
  restore();
}
process.exit(code);
