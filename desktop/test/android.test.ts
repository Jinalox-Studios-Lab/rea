import { describe, expect, it } from "vitest";
import {
  isPackageName,
  isSerial,
  parseApkPaths,
  parseDevices,
  parsePackages,
} from "../src/main/finder/android";

describe("android parsers", () => {
  it("accepts real package names and rejects shell-injection attempts", () => {
    expect(isPackageName("com.spotify.music")).toBe(true);
    expect(isPackageName("a.b")).toBe(true);
    expect(isPackageName("com.evil; rm -rf /")).toBe(false);
    expect(isPackageName("$(reboot)")).toBe(false);
    expect(isPackageName("nodots")).toBe(false);
  });
  it("validates serials", () => {
    expect(isSerial("emulator-5554")).toBe(true);
    expect(isSerial("192.168.1.5:5555")).toBe(true);
    expect(isSerial("bad serial")).toBe(false);
  });
  it("parses device -l output", () => {
    const out =
      "List of devices attached\nABC123  device product:x model:Pixel_7 device:p\nXYZ unauthorized\n";
    const d = parseDevices(out);
    expect(d).toHaveLength(2);
    expect(d[0]).toEqual({
      serial: "ABC123",
      state: "device",
      model: "Pixel 7",
    });
    expect(d[1].state).toBe("unauthorized");
  });
  it("parses package and apk-path output, dropping unsafe paths", () => {
    expect(parsePackages("package:com.a.b\npackage:bad\n", false)).toEqual([
      { name: "com.a.b", system: false },
    ]);
    expect(
      parseApkPaths(
        "package:/data/app/x/base.apk\npackage:/data/app/../../etc.apk\n",
      ),
    ).toEqual(["/data/app/x/base.apk"]);
  });
});
