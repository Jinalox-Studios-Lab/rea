import { describe, expect, it } from "vitest";
import { decideTool } from "../src/main/policy";

describe("tool policy", () => {
  it("auto-allows static read-only analysis", () => {
    expect(decideTool("inspect_pe_load_config").kind).toBe("allow");
    expect(decideTool("decompile_all").kind).toBe("allow");
    expect(decideTool("discover_tools").kind).toBe("allow");
  });
  it("asks before anything that runs or changes the target or device", () => {
    expect(decideTool("install_adb_package").kind).toBe("ask");
    expect(decideTool("instrument_with_frida").kind).toBe("ask");
    expect(decideTool("gdb_console").kind).toBe("ask");
  });
});
