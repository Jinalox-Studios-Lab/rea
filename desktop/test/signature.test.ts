import { describe, expect, it } from "vitest";
import { interpret, rowsFrom, signatureNote } from "../src/main/signature";

describe("rowsFrom", () => {
  it("finds rows under common container keys", () => {
    expect(rowsFrom({ normalized_result: { rows: [{ a: 1 }] } })).toEqual([
      { a: 1 },
    ]);
    expect(rowsFrom({ page: { signers: [{ scheme: "v2" }] } })).toEqual([
      { scheme: "v2" },
    ]);
  });
  it("returns [] when there is no row array", () => {
    expect(rowsFrom({ hello: "world" })).toEqual([]);
    expect(rowsFrom(null)).toEqual([]);
  });
});

describe("interpret", () => {
  const signers = (rows: unknown[]) => JSON.stringify({ rows });

  it("reports a validly signed APK with its fingerprint", () => {
    const fp = "a".repeat(64);
    const v = interpret(
      signers([{ scheme: "v2", certificate_sha256: fp.toUpperCase() }]),
      JSON.stringify({ rows: [{ scheme: "v2", matches_apk: true }] }),
    );
    expect(v.state).toBe("signed");
    expect(v.fingerprints).toEqual([fp]);
    expect(v.schemes).toEqual(["v2"]);
  });

  it("flags a tampered APK when a digest does not match", () => {
    const v = interpret(
      signers([{ scheme: "v2", certificate_sha256: "b".repeat(64) }]),
      JSON.stringify({ rows: [{ scheme: "v2", matches_apk: false }] }),
    );
    expect(v.state).toBe("invalid");
  });

  it("flags a decode error as invalid", () => {
    const v = interpret(signers([{ scheme: "v1", decode_error: "bad" }]), "{}");
    expect(v.state).toBe("invalid");
  });

  it("calls a cleanly-parsed empty signer list unsigned", () => {
    expect(interpret(JSON.stringify({ rows: [] }), "{}").state).toBe(
      "unsigned",
    );
  });

  it("stays unknown when the signer output can't be parsed", () => {
    expect(interpret("not json", "not json").state).toBe("unknown");
  });

  it("never claims to verify the signer", () => {
    const v = interpret(
      signers([{ scheme: "v3", certificate_sha256: "c".repeat(64) }]),
      JSON.stringify({ rows: [{ matches_apk: true }] }),
    );
    expect(v.detail.toLowerCase()).not.toContain("genuine");
    expect(v.detail.toLowerCase()).toContain("not who signed it");
    expect(signatureNote(v)).toContain("SHA-256");
  });
});
