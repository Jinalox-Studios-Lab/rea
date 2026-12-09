import { describe, expect, it } from "vitest";
import { bestPath, parseWindowsApps } from "../src/main/finder/windows";

describe("parseWindowsApps", () => {
  const exists = (p: string) =>
    p === "C:\\Program Files\\Zoom" || p === "C:\\Apps\\foo.exe";
  it("parses, de-dupes, cleans publisher and resolves paths", () => {
    const json = JSON.stringify([
      {
        kind: "desktop",
        name: "Zoom",
        version: "6.0",
        publisher: "Zoom Video",
        location: "C:\\Program Files\\Zoom",
        icon: "",
      },
      {
        kind: "desktop",
        name: "Zoom",
        version: "6.0",
        publisher: "Zoom Video",
        location: "C:\\Program Files\\Zoom",
        icon: "",
      },
      {
        kind: "store",
        name: "Foo",
        version: "1.2",
        publisher: "CN=Acme Corp, O=Acme",
        location: "",
        icon: "C:\\Apps\\foo.exe,0",
      },
      {
        kind: "desktop",
        name: "",
        version: "",
        publisher: "",
        location: "",
        icon: "",
      },
    ]);
    const apps = parseWindowsApps(json, exists);
    expect(apps).toHaveLength(2);
    const foo = apps.find((a) => a.name === "Foo")!;
    expect(foo.publisher).toBe("Acme Corp");
    expect(foo.path).toBe("C:\\Apps");
  });
  it("returns [] for empty output", () => {
    expect(parseWindowsApps("", () => false)).toEqual([]);
  });
});

describe("bestPath", () => {
  const exists = (p: string) => p === "C:\\Real" || p === "C:\\Real\\app.exe";
  it("prefers an existing install folder", () => {
    expect(bestPath("C:\\Real\\", "", exists)).toBe("C:\\Real");
  });
  it("falls back to the icon exe's folder", () => {
    expect(bestPath("C:\\Missing", "C:\\Real\\app.exe,0", exists)).toBe(
      "C:\\Real",
    );
  });
  it("returns null when nothing resolves", () => {
    expect(bestPath("", "", exists)).toBeNull();
  });
});
