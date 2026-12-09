import { randomBytes } from "node:crypto";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import {
  dirname,
  isAbsolute,
  normalize,
  relative,
  resolve,
  sep,
} from "node:path";

/** Write through a temp file and rename, so a crash never leaves half a file. */
export async function writeFileAtomic(
  path: string,
  data: string | Uint8Array,
): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.${randomBytes(6).toString("hex")}.tmp`;
  try {
    await writeFile(tmp, data, { mode: 0o600 });
    await rename(tmp, path);
  } catch (error) {
    await rm(tmp, { force: true });
    throw error;
  }
}

/**
 * Resolve `entry` under `root`, refusing anything that would land outside it
 * (zip-slip, absolute paths, drive letters, `..`).
 */
export function safeJoin(root: string, entry: string): string | null {
  const cleaned = entry.replace(/\\/g, "/");
  if (
    cleaned.includes("\0") ||
    isAbsolute(cleaned) ||
    /^[A-Za-z]:/.test(cleaned)
  )
    return null;
  const target = resolve(root, normalize(cleaned));
  const rel = relative(root, target);
  if (
    rel === "" ||
    rel.startsWith("..") ||
    isAbsolute(rel) ||
    rel.split(sep).includes("..")
  )
    return null;
  return target;
}

/** A filesystem-safe folder name derived from user-visible text. */
export function slug(text: string, max = 60): string {
  const s = text
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max);
  return s || "target";
}
