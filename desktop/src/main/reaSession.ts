// Owns one REA MCP server process for one teardown.
//
// REA runs on the Node runtime built into Electron (ELECTRON_RUN_AS_NODE), so
// the user never installs Node. The catalog runs in hot-cold mode: a handful of
// tools up front, the rest loaded on demand through `discover_tools`.

import { app } from "electron";
import { ensureEngine } from "./engine.js";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import type { Tool, CallToolResult } from "@modelcontextprotocol/client";

export interface ReaEngines {
  ghidraDir: string | null;
  jadxJar: string | null;
  adbPath: string | null;
}

/**
 * The environment REA starts with. Inherit the user's environment (PATH,
 * Java, Android SDK), but never hand REA anything that looks like our own
 * secrets, and pin the settings this app depends on.
 */
export function reaEnvironment(engines: ReaEngines): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v === undefined) continue;
    if (/^(ANTHROPIC_|CLAUDE_)/i.test(k)) continue;
    env[k] = v;
  }
  env.ELECTRON_RUN_AS_NODE = "1";
  env.REA_MCP_TOOL_CATALOG_PROFILE = "hot-cold";
  env.REA_MCP_OUTPUT_SCHEMA_PROFILE = "compact";
  if (engines.ghidraDir) env.GHIDRA_INSTALL_DIR = engines.ghidraDir;
  if (engines.jadxJar) env.REA_JADX_MCP_JAR = engines.jadxJar;
  if (engines.adbPath) env.REA_ADB_PATH = engines.adbPath;
  return env;
}

export class ReaSession {
  private readonly stderrTail: string[] = [];

  private constructor(private readonly client: Client) {}

  static async start(engines: ReaEngines): Promise<ReaSession> {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [await ensureEngine(), "mcp"],
      env: reaEnvironment(engines),
      stderr: "pipe",
    });
    const client = new Client({
      name: "jinalox-teardown",
      version: app.getVersion(),
    });
    const session = new ReaSession(client);
    transport.stderr?.on("data", (chunk: Buffer) =>
      session.keepStderr(chunk.toString("utf8")),
    );
    try {
      await client.connect(transport);
    } catch (error) {
      await client.close().catch(() => undefined);
      throw new Error(
        `REA didn't start: ${(error as Error).message}\n${session.stderr()}`.trim(),
      );
    }
    return session;
  }

  private keepStderr(text: string): void {
    this.stderrTail.push(text);
    while (this.stderrTail.length > 40) this.stderrTail.shift();
  }

  stderr(): string {
    return this.stderrTail.join("").slice(-4000);
  }

  async tools(): Promise<Tool[]> {
    const all: Tool[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.client.listTools(cursor ? { cursor } : undefined);
      all.push(...page.tools);
      cursor = page.nextCursor;
    } while (cursor);
    return all;
  }

  async call(
    name: string,
    args: Record<string, unknown>,
    signal: AbortSignal,
  ): Promise<CallToolResult> {
    return (await this.client.callTool(
      { name, arguments: args },
      {
        signal,
        timeout: 10 * 60_000,
        resetTimeoutOnProgress: true,
        maxTotalTimeout: 30 * 60_000,
      },
    )) as CallToolResult;
  }

  async close(): Promise<void> {
    await this.client.close().catch(() => undefined);
  }
}
