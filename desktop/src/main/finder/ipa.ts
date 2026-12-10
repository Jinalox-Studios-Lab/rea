// iPhone apps arrive as .ipa files. REA reads IPAs directly; this module only
// checks the one thing users need to know up front: whether the app binary is
// still FairPlay-encrypted (every App Store download is), which hides its code.

import { basename } from "node:path";
import yauzl from "yauzl";
import type { Target } from "../../shared/types.js";

const MAX_EXECUTABLE_BYTES = 512 * 1024 * 1024;
const MAX_ENTRIES = 200_000;

export type Encryption =
  | { kind: "encrypted" }
  | { kind: "decrypted" }
  | { kind: "unknown"; reason: string };

const LC_ENCRYPTION_INFO = 0x21;
const LC_ENCRYPTION_INFO_64 = 0x2c;

/** Reads every Mach-O slice in `buf`; any slice with cryptid != 0 means encrypted. */
export function machoEncryption(buf: Buffer): Encryption {
  if (buf.length < 8) return { kind: "unknown", reason: "file too small" };
  const magicBE = buf.readUInt32BE(0);
  if (magicBE === 0xcafebabe || magicBE === 0xcafebabf) {
    const is64 = magicBE === 0xcafebabf;
    const count = buf.readUInt32BE(4);
    if (count === 0 || count > 32)
      return { kind: "unknown", reason: "bad fat header" };
    let sawSlice = false;
    for (let i = 0; i < count; i++) {
      const entry = 8 + i * (is64 ? 32 : 20);
      if (entry + (is64 ? 32 : 20) > buf.length)
        return { kind: "unknown", reason: "truncated fat header" };
      const offset = is64
        ? Number(buf.readBigUInt64BE(entry + 8))
        : buf.readUInt32BE(entry + 8);
      const result = thinEncryption(buf, offset);
      if (result.kind === "encrypted") return result;
      if (result.kind === "decrypted") sawSlice = true;
    }
    return sawSlice
      ? { kind: "decrypted" }
      : { kind: "unknown", reason: "no readable slices" };
  }
  return thinEncryption(buf, 0);
}

function thinEncryption(buf: Buffer, base: number): Encryption {
  if (base + 32 > buf.length)
    return { kind: "unknown", reason: "truncated header" };
  const magic = buf.readUInt32LE(base);
  const is64 = magic === 0xfeedfacf;
  if (!is64 && magic !== 0xfeedface)
    return { kind: "unknown", reason: "not a Mach-O binary" };
  const ncmds = buf.readUInt32LE(base + 16);
  let off = base + (is64 ? 32 : 28);
  for (let i = 0; i < ncmds && i < 10_000; i++) {
    if (off + 8 > buf.length)
      return { kind: "unknown", reason: "truncated load commands" };
    const cmd = buf.readUInt32LE(off);
    const size = buf.readUInt32LE(off + 4);
    if (size < 8) return { kind: "unknown", reason: "malformed load command" };
    if (cmd === LC_ENCRYPTION_INFO || cmd === LC_ENCRYPTION_INFO_64) {
      if (off + 20 > buf.length)
        return { kind: "unknown", reason: "truncated encryption info" };
      return buf.readUInt32LE(off + 16) === 0
        ? { kind: "decrypted" }
        : { kind: "encrypted" };
    }
    off += size;
  }
  // No encryption command at all: never encrypted (for example an ad-hoc or dev build).
  return { kind: "decrypted" };
}

/** `Payload/Name.app/Name` is the main executable in practically every IPA. */
export function mainExecutableEntry(names: string[]): string | null {
  for (const n of names) {
    const m = /^Payload\/([^/]+)\.app\/([^/]+)$/.exec(n);
    if (m && m[1] === m[2]) return n;
  }
  return null;
}

function openZip(path: string): Promise<yauzl.ZipFile> {
  return new Promise((resolve, reject) =>
    yauzl.open(
      path,
      { lazyEntries: true, autoClose: false, validateEntrySizes: true },
      (err, zip) =>
        err || !zip ? reject(err ?? new Error("not a zip")) : resolve(zip),
    ),
  );
}

async function readEntries(zip: yauzl.ZipFile): Promise<yauzl.Entry[]> {
  return new Promise((resolve, reject) => {
    const entries: yauzl.Entry[] = [];
    zip.on("entry", (e: yauzl.Entry) => {
      entries.push(e);
      if (entries.length > MAX_ENTRIES) {
        reject(new Error("This .ipa has too many files to inspect."));
        return;
      }
      zip.readEntry();
    });
    zip.on("end", () => resolve(entries));
    zip.on("error", reject);
    zip.readEntry();
  });
}

async function readEntry(
  zip: yauzl.ZipFile,
  entry: yauzl.Entry,
): Promise<Buffer> {
  if (entry.uncompressedSize > MAX_EXECUTABLE_BYTES)
    throw new Error("The app binary is too large to check.");
  return new Promise((resolve, reject) =>
    zip.openReadStream(entry, (err, stream) => {
      if (err || !stream) return reject(err ?? new Error("unreadable entry"));
      const chunks: Buffer[] = [];
      stream.on("data", (c: Buffer) => chunks.push(c));
      stream.on("end", () => resolve(Buffer.concat(chunks)));
      stream.on("error", reject);
    }),
  );
}

export async function importIpa(path: string): Promise<Target> {
  if (!/\.ipa$/i.test(path))
    throw new Error("Choose an iPhone app file that ends in .ipa.");
  let zip: yauzl.ZipFile;
  try {
    zip = await openZip(path);
  } catch {
    throw new Error(
      "That file isn't a readable .ipa (it should be a zip archive).",
    );
  }
  try {
    const entries = await readEntries(zip);
    const exeName = mainExecutableEntry(entries.map((e) => e.fileName));
    const appName = exeName
      ? exeName.split("/")[1].replace(/\.app$/, "")
      : basename(path, ".ipa");
    const notes = ["iPhone app package (.ipa) supplied by the user."];
    if (!exeName) {
      notes.push(
        "The main executable could not be located inside Payload/*.app; encryption status is unknown.",
      );
    } else {
      const exe = entries.find((e) => e.fileName === exeName)!;
      const enc = machoEncryption(await readEntry(zip, exe));
      if (enc.kind === "encrypted") {
        notes.push(
          "The main executable is FairPlay-ENCRYPTED (App Store copy). Its compiled code cannot be disassembled; " +
            "analyze resources, Info.plist, entitlements, frameworks, embedded web/JS bundles and strings instead, and say so in the report.",
        );
      } else if (enc.kind === "decrypted") {
        notes.push(
          "The main executable is not encrypted, so its code can be analyzed.",
        );
      } else {
        notes.push(`Encryption status unknown (${enc.reason}).`);
      }
    }
    return { label: appName, path, source: "ios", notes };
  } finally {
    zip.close();
  }
}
