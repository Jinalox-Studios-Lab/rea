// Locates the REA engine, extracting the bundled archive on first run.
//
// The engine ships as resources/rea-engine.tar (electron-builder won't copy a
// node_modules tree loose, so it travels as one archive). On first launch, or
// after an app update bumps the version, it's unpacked into userData once; the
// launcher is then resolved from there.

import { app } from "electron";
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const LAUNCHER_REL = join("node_modules", "rea-agents", "scripts", "rea.mjs");

function bundledArchive(): string {
  return join(process.resourcesPath, "rea", "rea-engine.tar");
}

function bundledVersion(): string {
  try {
    return readFileSync(
      join(process.resourcesPath, "rea", "rea-version.txt"),
      "utf8",
    ).trim();
  } catch {
    return "unknown";
  }
}

function extractedDir(): string {
  return join(app.getPath("userData"), "engine", bundledVersion());
}

/** In development the engine runs straight from the repo checkout. */
function devLauncher(): string | null {
  const candidates = [
    process.env.TEARDOWN_REA_LAUNCHER ?? "",
    resolve(app.getAppPath(), "..", "scripts", "rea.mjs"),
  ];
  return candidates.find((p) => p !== "" && existsSync(p)) ?? null;
}

let ready: Promise<string> | null = null;

/** Resolves to the absolute path of the REA launcher, extracting once if needed. */
export function ensureEngine(): Promise<string> {
  if (!ready) ready = resolveEngine();
  return ready;
}

async function resolveEngine(): Promise<string> {
  if (!app.isPackaged) {
    const dev = devLauncher();
    if (dev) return dev;
  }
  const target = join(extractedDir(), LAUNCHER_REL);
  if (existsSync(target)) return target;

  const archive = bundledArchive();
  if (!existsSync(archive)) {
    throw new Error(
      "The REA engine is missing from this install. Reinstall JINALOX Teardown.",
    );
  }
  // Extract into a temp dir, then move into place, so a crash mid-extract never
  // leaves a half-populated engine that looks ready.
  const dest = extractedDir();
  await mkdir(join(app.getPath("userData"), "engine"), { recursive: true });
  const staging = await mkdtemp(join(tmpdir(), "rea-engine-"));
  try {
    await execFileAsync("tar", ["-xf", archive, "-C", staging], {
      maxBuffer: 64 * 1024 * 1024,
    });
    await rm(dest, { recursive: true, force: true });
    await rename(staging, dest);
  } catch (error) {
    await rm(staging, { recursive: true, force: true });
    throw new Error(
      `Couldn't unpack the REA engine: ${(error as Error).message}`,
    );
  }
  if (!existsSync(target))
    throw new Error(
      "The REA engine archive is incomplete. Reinstall JINALOX Teardown.",
    );
  return target;
}
