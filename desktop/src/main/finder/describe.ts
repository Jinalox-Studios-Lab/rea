// Turn any user-picked path into a Target with a few helpful notes.

import { readdir, stat } from "node:fs/promises";
import { basename, extname, isAbsolute, join } from "node:path";
import type { Target } from "../../shared/types.js";
import type { ReaEngines } from "../reaSession.js";
import { inspectApkSignature, signatureNote } from "../signature.js";
import { importIpa } from "./ipa.js";

const APK_FAMILY = new Set([".apk", ".apks", ".xapk", ".apkm"]);

/** For an APK target, attach the signing verdict and a note for the agent. */
export async function withApkSignature(
  target: Target,
  engines: ReaEngines,
): Promise<Target> {
  const apk = await apkToCheck(target.path);
  if (!apk) return target;
  const signature = await inspectApkSignature(apk, engines);
  return {
    ...target,
    signature,
    notes: [...target.notes, signatureNote(signature)],
  };
}

/** The APK file to check: the file itself, or the base split inside a pulled folder. */
async function apkToCheck(path: string): Promise<string | null> {
  if (APK_FAMILY.has(extname(path).toLowerCase())) return path;
  const info = await stat(path).catch(() => null);
  if (!info?.isDirectory()) return null;
  const names = (await readdir(path).catch(() => [])).filter((n) =>
    n.toLowerCase().endsWith(".apk"),
  );
  if (names.length === 0) return null;
  const base = names.find((n) => /base/i.test(n)) ?? names.sort()[0];
  return join(path, base);
}

const KIND_NOTES: Record<string, string> = {
  ".exe": "Windows executable (PE).",
  ".dll": "Windows library (PE).",
  ".msi": "Windows Installer package.",
  ".msix": "Windows app package (MSIX).",
  ".appx": "Windows app package (AppX).",
  ".apk": "Android app package.",
  ".aab": "Android App Bundle.",
  ".xapk": "Android app bundle (XAPK).",
  ".asar": "Electron application archive.",
  ".jar": "Java archive.",
  ".so": "Linux/Android native library (ELF).",
  ".dylib": "macOS/iOS dynamic library (Mach-O).",
  ".wasm": "WebAssembly module.",
};

export async function describePath(
  path: string,
  source: Target["source"] = "file",
): Promise<Target> {
  if (typeof path !== "string" || !isAbsolute(path) || path.includes("\0")) {
    throw new Error("Pick a file or folder on this computer.");
  }
  if (/\.ipa$/i.test(path)) return importIpa(path);
  const info = await stat(path).catch(() => null);
  if (!info) throw new Error("That file or folder doesn't exist anymore.");
  const notes: string[] = [];
  if (info.isDirectory()) {
    notes.push(
      "A folder: likely an installed app's directory. Find its main executable(s) and any app.asar or resources first.",
    );
  } else {
    const kind = KIND_NOTES[extname(path).toLowerCase()];
    if (kind) notes.push(kind);
    notes.push(`File size: ${(info.size / (1024 * 1024)).toFixed(1)} MB.`);
  }
  return {
    label: info.isDirectory() ? basename(path) : basename(path, extname(path)),
    path,
    source,
    notes,
  };
}
