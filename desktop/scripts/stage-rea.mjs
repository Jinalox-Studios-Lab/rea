// Copies the built REA engine into desktop/resources/rea so electron-builder
// bundles it under the app's resources. Run after REA is built (dist/ exists).
//
// REA ships as published: its dist/, runtime scripts, the bridge files its
// package.json lists, and its production node_modules. Dev-only packages are
// left out by installing with --omit=dev into the staged copy.

import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const reaRoot = resolve(here, "..", "..");
const stageRoot = resolve(here, "..", "vendor");
const engineRoot = join(stageRoot, "engine");
const pkgRoot = join(engineRoot, "node_modules", "rea-agents");

if (!existsSync(join(reaRoot, "dist", "cli-runtime", "cli.js"))) {
  console.error(
    "REA isn't built. Run `npm ci && npm run build` in the repo root first.",
  );
  process.exit(1);
}

console.log("Staging REA into", stageRoot);
rmSync(stageRoot, { recursive: true, force: true });
mkdirSync(pkgRoot, { recursive: true });

// The engine's own code and the launcher.
for (const dir of ["dist", "scripts", "bridge"])
  cpSync(join(reaRoot, dir), join(pkgRoot, dir), { recursive: true });
cpSync(join(reaRoot, "package.json"), join(pkgRoot, "package.json"));
cpSync(join(reaRoot, "package-lock.json"), join(pkgRoot, "package-lock.json"));

// Production dependencies only, installed fresh so no dev tooling rides along.
console.log("Installing REA production dependencies…");
execFileSync(
  "npm",
  ["ci", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund"],
  {
    cwd: pkgRoot,
    stdio: "inherit",
    // shell:true so Windows resolves npm.cmd (Node 24 won't spawn a .cmd directly)
    // and POSIX resolves npm on PATH. Args here are fixed literals, no user input.
    shell: true,
  },
);

// A marker so the app can show which REA version is bundled.
const reaVersion = JSON.parse(
  readFileSync(join(pkgRoot, "package.json"), "utf8"),
).version;
writeFileSync(join(stageRoot, "rea-version.txt"), reaVersion);

// Pack the engine into one tar archive. electron-builder copies loose files
// into resources verbatim but strips node_modules directories, so a single
// archive is the reliable way to carry the engine; main.ts extracts it once.
console.log("Packing the engine archive…");
execFileSync(
  "tar",
  ["-cf", join(stageRoot, "rea-engine.tar"), "-C", engineRoot, "."],
  { stdio: "inherit" },
);
rmSync(engineRoot, { recursive: true, force: true });
console.log(`Staged REA ${reaVersion} as rea-engine.tar.`);
