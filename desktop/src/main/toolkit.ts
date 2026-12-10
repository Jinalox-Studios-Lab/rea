// Readiness of REA's deep-analysis engines, from `rea doctor --json`.

import type { ToolkitCheck } from "../shared/types.js";
import { run } from "./exec.js";
import type { ReaEngines } from "./reaSession.js";
import { ensureEngine } from "./engine.js";
import { reaEnvironment } from "./reaSession.js";

const LABELS: Record<string, string> = {
  node: "REA runtime",
  host: "This computer",
  ghidra: "Ghidra (native code decompiler)",
  jadx: "jadx (Android code decompiler)",
  hopper: "Hopper (macOS disassembler)",
  "ida-registration": "IDA Pro",
  java: "Java",
  adb: "Android tools (adb)",
};

export function parseDoctor(stdout: string): ToolkitCheck[] {
  const parsed = JSON.parse(stdout) as {
    scope_checks?: unknown[];
    checks?: unknown[];
  };
  const rows = (parsed.scope_checks ?? parsed.checks ?? []) as Array<
    Record<string, unknown>
  >;
  return rows
    .filter((r) => typeof r.name === "string")
    .map((r) => ({
      name: LABELS[r.name as string] ?? (r.name as string),
      ok: r.ok === true,
      detail: typeof r.detail === "string" ? r.detail : null,
      remediation: typeof r.remediation === "string" ? r.remediation : null,
    }));
}

export async function checkToolkit(
  engines: ReaEngines,
): Promise<ToolkitCheck[]> {
  let stdout: string;
  try {
    ({ stdout } = await run(
      process.execPath,
      [await ensureEngine(), "doctor", "--json"],
      {
        env: reaEnvironment(engines),
        timeoutMs: 120_000,
      },
    ));
  } catch (error) {
    // doctor exits non-zero when something is missing but still prints its JSON report.
    const out = (error as { stdout?: string }).stdout;
    if (!out) throw error;
    stdout = out;
  }
  return parseDoctor(stdout);
}
