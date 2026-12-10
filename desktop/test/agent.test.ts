import { describe, expect, it } from "vitest";
import type { MessageParam } from "@anthropic-ai/sdk/resources/messages";
import {
  clip,
  extractReport,
  moveCacheBreakpoint,
  summarizeInput,
  toolResultText,
} from "../src/main/agent";

describe("agent helpers", () => {
  it("clips long text with a notice", () => {
    const out = clip("x".repeat(100), 10);
    expect(out.startsWith("xxxxxxxxxx")).toBe(true);
    expect(out).toContain("Output cut");
  });
  it("summarizes scalar inputs only", () => {
    expect(summarizeInput({ path: "/a/b", limit: 32, nested: { x: 1 } })).toBe(
      "path: /a/b, limit: 32",
    );
  });
  it("extracts a report from chatter and falls back when absent", () => {
    expect(
      extractReport("sure!\n# Teardown: Foo\n## In plain English\nhi", "X"),
    ).toBe("# Teardown: Foo\n## In plain English\nhi");
    expect(extractReport("just notes", "Slack")).toBe(
      "# Teardown: Slack\n\njust notes",
    );
  });
  it("flattens tool result content", () => {
    expect(
      toolResultText({
        content: [
          { type: "text", text: "a" },
          { type: "text", text: "b" },
        ],
      } as any),
    ).toBe("a\nb");
  });
  it("keeps exactly one cache breakpoint, on the last tool_result", () => {
    const messages = [
      {
        role: "user",
        content: [
          {
            type: "tool_result",
            tool_use_id: "1",
            content: "a",
            cache_control: { type: "ephemeral" },
          },
        ],
      },
      {
        role: "user",
        content: [{ type: "tool_result", tool_use_id: "2", content: "b" }],
      },
    ] as MessageParam[];
    moveCacheBreakpoint(messages);
    const first = (messages[0].content as any[])[0];
    const second = (messages[1].content as any[])[0];
    expect(first.cache_control).toBeUndefined();
    expect(second.cache_control).toEqual({ type: "ephemeral" });
  });
});
