import { describe, expect, it } from "vitest";
import { safeJoin, slug } from "../src/main/fsUtil";

describe("safeJoin", () => {
  const root = "/data/t";
  it("joins a plain name", () => {
    expect(safeJoin(root, "base.apk")).toBe("/data/t/base.apk");
  });
  it("refuses traversal, absolute paths and drive letters", () => {
    expect(safeJoin(root, "../escape")).toBeNull();
    expect(safeJoin(root, "a/../../escape")).toBeNull();
    expect(safeJoin(root, "/etc/passwd")).toBeNull();
    expect(safeJoin(root, "C:\\windows")).toBeNull();
    expect(safeJoin(root, "x\0y")).toBeNull();
  });
});

describe("slug", () => {
  it("keeps safe characters and strips the rest", () => {
    expect(slug("com.example.App")).toBe("com.example.App");
    expect(slug("weird/../name!")).toBe("weird-..-name");
    expect(slug("")).toBe("target");
  });
});
