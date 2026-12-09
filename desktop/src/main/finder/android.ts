// Android over USB: list devices and apps with adb, then pull an app's APKs to this PC.
//
// Everything passed to `adb shell` is validated first: the device's shell
// interprets that text, so a package name must never carry shell syntax.

import { existsSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { app } from "electron";
import type {
  AndroidDevice,
  AndroidPackage,
  Target,
} from "../../shared/types.js";
import { run } from "../exec.js";
import { safeJoin, slug } from "../fsUtil.js";

const PACKAGE_RE = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)+$/;
const SERIAL_RE = /^[A-Za-z0-9._:\-]{1,128}$/;
const DEVICE_APK_RE = /^\/[A-Za-z0-9._@+\-=~/]+\.apk$/;

export function isPackageName(v: string): boolean {
  return v.length <= 255 && PACKAGE_RE.test(v);
}
export function isSerial(v: string): boolean {
  return SERIAL_RE.test(v);
}

export function adbCandidates(configured: string | null): string[] {
  const list: string[] = [];
  if (configured) list.push(configured);
  const local = process.env.LOCALAPPDATA;
  if (local)
    list.push(join(local, "Android", "Sdk", "platform-tools", "adb.exe"));
  if (process.env.ANDROID_HOME)
    list.push(
      join(
        process.env.ANDROID_HOME,
        "platform-tools",
        process.platform === "win32" ? "adb.exe" : "adb",
      ),
    );
  list.push(process.platform === "win32" ? "adb.exe" : "adb");
  return list;
}

export async function resolveAdb(configured: string | null): Promise<string> {
  for (const candidate of adbCandidates(configured)) {
    const isBare = !candidate.includes("/") && !candidate.includes("\\");
    if (!isBare && !existsSync(candidate)) continue;
    try {
      await run(candidate, ["version"], { timeoutMs: 15_000 });
      return candidate;
    } catch {
      // try the next one
    }
  }
  throw new Error(
    "Android tools (adb) aren't installed. Install Google's “SDK Platform-Tools”, then set its adb.exe in Setup.",
  );
}

export function parseDevices(stdout: string): AndroidDevice[] {
  const devices: AndroidDevice[] = [];
  for (const line of stdout.split(/\r?\n/).slice(1)) {
    const m = /^(\S+)\s+(\S+)(.*)$/.exec(line.trim());
    if (!m || !isSerial(m[1])) continue;
    const model = /\bmodel:(\S+)/.exec(m[3])?.[1]?.replace(/_/g, " ") ?? null;
    devices.push({ serial: m[1], state: m[2], model });
  }
  return devices;
}

export async function listDevices(
  adbPath: string | null,
): Promise<AndroidDevice[]> {
  const adb = await resolveAdb(adbPath);
  const { stdout } = await run(adb, ["devices", "-l"], { timeoutMs: 30_000 });
  return parseDevices(stdout);
}

export function parsePackages(
  stdout: string,
  system: boolean,
): AndroidPackage[] {
  return stdout
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/^package:/, ""))
    .filter(isPackageName)
    .map((name) => ({ name, system }));
}

export async function listPackages(
  adbPath: string | null,
  serial: string,
  includeSystem: boolean,
): Promise<AndroidPackage[]> {
  if (!isSerial(serial)) throw new Error("That device ID isn't valid.");
  const adb = await resolveAdb(adbPath);
  const third = await run(
    adb,
    ["-s", serial, "shell", "pm", "list", "packages", "-3"],
    { timeoutMs: 60_000 },
  );
  const apps = parsePackages(third.stdout, false);
  if (includeSystem) {
    const sys = await run(
      adb,
      ["-s", serial, "shell", "pm", "list", "packages", "-s"],
      { timeoutMs: 60_000 },
    );
    apps.push(...parsePackages(sys.stdout, true));
  }
  return apps.sort((a, b) => a.name.localeCompare(b.name));
}

export function parseApkPaths(stdout: string): string[] {
  return stdout
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/^package:/, ""))
    .filter((p) => DEVICE_APK_RE.test(p) && !p.includes(".."));
}

export async function pullPackage(
  adbPath: string | null,
  serial: string,
  pkg: string,
): Promise<Target> {
  if (!isSerial(serial)) throw new Error("That device ID isn't valid.");
  if (!isPackageName(pkg))
    throw new Error("That isn't a valid Android package name.");
  const adb = await resolveAdb(adbPath);
  const { stdout } = await run(
    adb,
    ["-s", serial, "shell", "pm", "path", pkg],
    { timeoutMs: 60_000 },
  );
  const remote = parseApkPaths(stdout);
  if (remote.length === 0)
    throw new Error(`The phone didn't report any APK files for ${pkg}.`);

  const root = join(app.getPath("userData"), "targets", "android");
  const dest = join(root, `${slug(pkg)}-${Date.now()}`);
  await mkdir(dest, { recursive: true });
  try {
    for (const path of remote) {
      const name = path.split("/").pop() ?? "base.apk";
      const local = safeJoin(dest, slug(name, 120));
      if (!local)
        throw new Error(`Refused an unsafe file name from the phone: ${name}`);
      await run(adb, ["-s", serial, "pull", path, local], {
        timeoutMs: 15 * 60_000,
      });
    }
  } catch (error) {
    await rm(dest, { recursive: true, force: true });
    throw error;
  }

  const isSplit = remote.length > 1;
  return {
    label: pkg,
    path: isSplit
      ? dest
      : join(dest, slug(remote[0].split("/").pop() ?? "base.apk", 120)),
    source: "android",
    notes: [
      `Android package ${pkg}, pulled from device ${serial}.`,
      isSplit
        ? `Installed as ${remote.length} split APKs; all are in this folder (base.apk is the main one).`
        : "Installed as a single APK.",
    ],
  };
}
