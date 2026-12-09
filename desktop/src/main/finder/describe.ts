// Turn any user-picked path into a Target with a few helpful notes.

import { stat } from "node:fs/promises";
import { basename, extname, isAbsolute } from "node:path";
import type { Target } from "../../shared/types.js";
import { importIpa } from "./ipa.js";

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
