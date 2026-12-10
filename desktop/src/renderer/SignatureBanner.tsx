import type { SignatureVerdict } from "../shared/types";

const TONE = {
  signed: "sig-ok",
  unsigned: "sig-warn",
  invalid: "sig-bad",
  unknown: "sig-unknown",
} as const;
const WORD = {
  signed: "Signed",
  unsigned: "Unsigned",
  invalid: "Tampered",
  unknown: "Signature unknown",
} as const;

/** Shows an APK's signing verdict and its certificate fingerprint, without vouching for the signer. */
export function SignatureBanner({
  signature,
}: {
  signature: SignatureVerdict;
}) {
  const fingerprint = signature.fingerprints[0];
  return (
    <div className={`sig ${TONE[signature.state]}`}>
      <div className="sig-head">
        <span className="sig-word">{WORD[signature.state]}</span>
        {signature.schemes.length > 0 && (
          <span className="sig-schemes">{signature.schemes.join(" · ")}</span>
        )}
      </div>
      <p className="sig-detail">{signature.detail}</p>
      {fingerprint && (
        <p className="sig-fp">
          <span className="sig-fp-label">Signer cert</span>
          <code title={signature.fingerprints.join("\n")}>{fingerprint}</code>
          {signature.fingerprints.length > 1 && (
            <span className="sig-more">
              +{signature.fingerprints.length - 1} more
            </span>
          )}
        </p>
      )}
    </div>
  );
}
