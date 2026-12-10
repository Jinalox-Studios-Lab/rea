// Reads an APK's signing information with REA's apk-signature parser.
//
// This answers "is this APK validly signed, and by which certificate?" — not
// "is this the real developer?", which no tool can know without a reference
// fingerprint. The app shows the fingerprint and leaves that judgment to the
// user, so it never falsely vouches for a downloaded file.

import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import type { CallToolResult } from "@modelcontextprotocol/client";
import { app } from "electron";
import type { SignatureVerdict } from "../shared/types.js";
import { ensureEngine } from "./engine.js";
import { reaEnvironment } from "./reaSession.js";
import type { ReaEngines } from "./reaSession.js";

const SHA256_RE = /\b[0-9a-f]{64}\b/gi;

/** Pull the first array of row objects out of whatever shape REA returned. */
export function rowsFrom(parsed: unknown): Record<string, unknown>[] {
  const seen = new Set<unknown>();
  const walk = (
    node: unknown,
    depth: number,
  ): Record<string, unknown>[] | null => {
    if (
      depth > 6 ||
      node === null ||
      typeof node !== "object" ||
      seen.has(node)
    )
      return null;
    seen.add(node);
    for (const key of ["rows", "records", "items", "signers", "occurrences"]) {
      const v = (node as Record<string, unknown>)[key];
      if (Array.isArray(v) && v.every((x) => x && typeof x === "object"))
        return v as Record<string, unknown>[];
    }
    for (const v of Object.values(node as Record<string, unknown>)) {
      const found = walk(v, depth + 1);
      if (found) return found;
    }
    return null;
  };
  return walk(parsed, 0) ?? [];
}

function textOf(result: CallToolResult): string {
  return (result.content ?? [])
    .map((b) =>
      b.type === "text"
        ? b.text
        : b.type === "resource" && "text" in b.resource
          ? String(b.resource.text)
          : "",
    )
    .join("\n");
}

/** Turn the parser's signer/digest rows into a plain verdict. Never throws. */
export function interpret(
  signerText: string,
  digestText: string,
): SignatureVerdict {
  let signers: Record<string, unknown>[] = [];
  let digests: Record<string, unknown>[] = [];
  try {
    signers = rowsFrom(JSON.parse(signerText));
  } catch {
    /* fall through to unknown */
  }
  try {
    digests = rowsFrom(JSON.parse(digestText));
  } catch {
    /* digests are optional for the verdict */
  }

  const schemes = [
    ...new Set(signers.map((s) => String(s.scheme ?? "")).filter(Boolean)),
  ].sort();
  const fingerprints = [
    ...new Set(
      signers
        .map((s) => String(s.certificate_sha256 ?? "").toLowerCase())
        .flatMap((v) => v.match(SHA256_RE) ?? [])
        .map((v) => v.toLowerCase()),
    ),
  ];
  const decodeError = signers.some((s) => s.decode_error);

  if (signers.length === 0) {
    // A real parse that found no signers means unsigned; a failed parse is unknown.
    const parsedOk = isJson(signerText);
    return {
      state: parsedOk ? "unsigned" : "unknown",
      schemes: [],
      fingerprints: [],
      detail: parsedOk
        ? "No signing certificate found. An unsigned APK can't be trusted and won't install on a normal device."
        : "Couldn't read the signature; see the Security posture section of the report.",
    };
  }

  const digestChecked = digests.filter((d) => "matches_apk" in d);
  const anyMismatch = digestChecked.some((d) => d.matches_apk === false);
  if (decodeError || anyMismatch) {
    return {
      state: "invalid",
      schemes,
      fingerprints,
      detail:
        "The APK is signed but the signature doesn't match its contents — it was likely tampered with after signing. Do not install it.",
    };
  }
  return {
    state: "signed",
    schemes,
    fingerprints,
    detail:
      "Validly signed. This proves it hasn't changed since signing, not who signed it — compare the fingerprint below with the developer's known certificate.",
  };
}

function isJson(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

export async function inspectApkSignature(
  apkPath: string,
  engines: ReaEngines,
): Promise<SignatureVerdict> {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [await ensureEngine(), "mcp"],
    env: reaEnvironment(engines),
    stderr: "pipe",
  });
  const client = new Client({
    name: "jinalox-teardown-sig",
    version: app.getVersion(),
  });
  try {
    await client.connect(transport);
    await client
      .callTool(
        {
          name: "discover_tools",
          arguments: { names: ["inspect_apk_signature"] },
        },
        { timeout: 60_000 },
      )
      .catch(() => undefined);
    const call = (view: Record<string, unknown>) =>
      client.callTool(
        { name: "inspect_apk_signature", arguments: { path: apkPath, view } },
        { timeout: 120_000 },
      ) as Promise<CallToolResult>;
    const signerResult = await call({
      collection: "signers",
      fields: ["scheme", "certificate_sha256", "decode_error"],
    });
    const digestResult = await call({
      collection: "digests",
      fields: ["scheme", "matches_apk"],
    }).catch(() => ({ content: [] }) as CallToolResult);
    if (signerResult.isError) {
      return {
        state: "unknown",
        schemes: [],
        fingerprints: [],
        detail: "The signature couldn't be read on this file.",
      };
    }
    return interpret(textOf(signerResult), textOf(digestResult));
  } catch {
    return {
      state: "unknown",
      schemes: [],
      fingerprints: [],
      detail: "The signature check couldn't run on this file.",
    };
  } finally {
    await client.close().catch(() => undefined);
  }
}

/** A one-line note for the teardown agent, so the signer context reaches the report. */
export function signatureNote(v: SignatureVerdict): string {
  const fp = v.fingerprints.length
    ? ` Signer cert SHA-256: ${v.fingerprints.join(", ")}.`
    : "";
  const schemes = v.schemes.length ? ` Schemes: ${v.schemes.join(", ")}.` : "";
  return `APK signature — ${v.state}. ${v.detail}${schemes}${fp}`;
}
