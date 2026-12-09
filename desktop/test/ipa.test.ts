import { describe, expect, it } from "vitest";
import { machoEncryption, mainExecutableEntry } from "../src/main/finder/ipa";

/** Build a minimal 64-bit Mach-O with one LC_ENCRYPTION_INFO_64 command. */
function macho64(cryptid: number): Buffer {
  const header = Buffer.alloc(32);
  header.writeUInt32LE(0xfeedfacf, 0); // magic
  header.writeUInt32LE(0x0100000c, 4); // cputype arm64 (unused by parser)
  header.writeUInt32LE(1, 16); // ncmds
  const cmd = Buffer.alloc(24);
  cmd.writeUInt32LE(0x2c, 0); // LC_ENCRYPTION_INFO_64
  cmd.writeUInt32LE(24, 4); // cmdsize
  cmd.writeUInt32LE(4096, 8); // cryptoff
  cmd.writeUInt32LE(16384, 12); // cryptsize
  cmd.writeUInt32LE(cryptid, 16); // cryptid
  return Buffer.concat([header, cmd]);
}

describe("machoEncryption", () => {
  it("flags a FairPlay-encrypted binary (cryptid 1)", () => {
    expect(machoEncryption(macho64(1))).toEqual({ kind: "encrypted" });
  });
  it("reports a decrypted binary (cryptid 0)", () => {
    expect(machoEncryption(macho64(0))).toEqual({ kind: "decrypted" });
  });
  it("treats a binary with no encryption command as decrypted", () => {
    const h = Buffer.alloc(32);
    h.writeUInt32LE(0xfeedfacf, 0);
    h.writeUInt32LE(0, 16); // ncmds = 0
    expect(machoEncryption(h)).toEqual({ kind: "decrypted" });
  });
  it("reads an encrypted slice inside a fat binary", () => {
    const slice = macho64(1);
    const fat = Buffer.alloc(8 + 20 + slice.length);
    fat.writeUInt32BE(0xcafebabe, 0);
    fat.writeUInt32BE(1, 4); // one slice
    fat.writeUInt32BE(8 + 20, 16); // offset to the slice
    slice.copy(fat, 8 + 20);
    expect(machoEncryption(fat)).toEqual({ kind: "encrypted" });
  });
  it("does not crash on junk", () => {
    expect(machoEncryption(Buffer.from([1, 2, 3])).kind).toBe("unknown");
    expect(machoEncryption(Buffer.alloc(0)).kind).toBe("unknown");
  });
});

describe("mainExecutableEntry", () => {
  it("finds Payload/Name.app/Name", () => {
    expect(
      mainExecutableEntry([
        "Payload/Foo.app/Info.plist",
        "Payload/Foo.app/Foo",
      ]),
    ).toBe("Payload/Foo.app/Foo");
  });
  it("returns null when there is no app executable", () => {
    expect(
      mainExecutableEntry([
        "Payload/Foo.app/Info.plist",
        "iTunesMetadata.plist",
      ]),
    ).toBeNull();
  });
});
