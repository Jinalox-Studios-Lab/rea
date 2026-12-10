import { useState } from "react";
import type { ModelId, PublicSettings, ToolkitCheck } from "../../shared/types";
import { api, errorText } from "../api";

const MODELS: { id: ModelId; label: string; note: string }[] = [
  {
    id: "claude-sonnet-5-5",
    label: "Claude Sonnet 5.5",
    note: "Best balance of depth and cost. Recommended.",
  },
  {
    id: "claude-opus-5-5",
    label: "Claude Opus 5.5",
    note: "Deepest analysis, highest cost.",
  },
  {
    id: "claude-haiku-5-5",
    label: "Claude Haiku 5.5",
    note: "Fast and cheap, lighter reports.",
  },
];

export function SetupScreen({
  settings,
  onChange,
}: {
  settings: PublicSettings | null;
  onChange(s: PublicSettings): void;
}) {
  const [key, setKey] = useState("");
  const [keyMsg, setKeyMsg] = useState<{ ok: boolean; text: string } | null>(
    null,
  );
  const [checks, setChecks] = useState<ToolkitCheck[] | null>(null);
  const [checking, setChecking] = useState(false);
  const [toolkitError, setToolkitError] = useState<string | null>(null);

  if (!settings) return <section className="screen" />;

  const save = async (patch: Parameters<typeof api.settings.update>[0]) => {
    try {
      onChange(await api.settings.update(patch));
    } catch (e) {
      setToolkitError(errorText(e));
    }
  };

  const saveKey = async () => {
    try {
      onChange(await api.settings.setApiKey(key));
      setKey("");
      const test = await api.settings.testApiKey();
      setKeyMsg({
        ok: test.ok,
        text: test.ok
          ? "Saved and encrypted. Claude accepted it."
          : test.message,
      });
    } catch (e) {
      setKeyMsg({ ok: false, text: errorText(e) });
    }
  };

  const runCheck = async () => {
    setChecking(true);
    setToolkitError(null);
    try {
      setChecks(await api.toolkit.check());
    } catch (e) {
      setToolkitError(errorText(e));
    } finally {
      setChecking(false);
    }
  };

  const pick = async (field: "adbPath" | "ghidraDir" | "jadxJar") => {
    const path =
      field === "ghidraDir"
        ? await api.settings.pickFolder()
        : await api.settings.pickFile(
            field === "adbPath"
              ? [{ name: "adb", extensions: ["exe"] }]
              : [{ name: "jadx MCP jar", extensions: ["jar"] }],
          );
    if (path) await save({ [field]: path });
  };

  return (
    <section className="screen setup">
      <header className="screen-head">
        <h1>Setup</h1>
      </header>

      <div className="setup-grid">
        <section className="panel">
          <h2>Claude API key</h2>
          <p className="hint">
            {settings.hasApiKey
              ? "A key is saved, encrypted with your Windows account. It never leaves this PC except to call Claude."
              : "Paste a key from console.anthropic.com. It's encrypted with your Windows account and never shown again."}
          </p>
          {!settings.encryptionAvailable && (
            <p className="dock-error">
              Windows encrypted storage isn't available, so a key can't be
              saved.
            </p>
          )}
          <div className="row">
            <input
              className="search"
              type="password"
              autoComplete="off"
              spellCheck={false}
              placeholder={
                settings.hasApiKey ? "Replace the saved key" : "sk-ant-…"
              }
              value={key}
              onChange={(e) => setKey(e.target.value)}
              aria-label="Claude API key"
            />
            <button
              className="btn btn-primary"
              disabled={key.trim().length < 20}
              onClick={() => void saveKey()}
            >
              Save key
            </button>
          </div>
          {settings.hasApiKey && (
            <div className="row">
              <button
                className="btn btn-quiet"
                onClick={() =>
                  void api.settings
                    .testApiKey()
                    .then((r) => setKeyMsg({ ok: r.ok, text: r.message }))
                }
              >
                Test key
              </button>
              <button
                className="btn btn-quiet"
                onClick={() => void api.settings.clearApiKey().then(onChange)}
              >
                Remove key
              </button>
            </div>
          )}
          {keyMsg && (
            <p className={keyMsg.ok ? "ok-text" : "dock-error"}>
              {keyMsg.text}
            </p>
          )}
        </section>

        <section className="panel">
          <h2>Teardown depth</h2>
          <fieldset className="choices">
            <legend className="sr-only">Model</legend>
            {MODELS.map((m) => (
              <label
                key={m.id}
                className={`choice${settings.model === m.id ? " is-on" : ""}`}
              >
                <input
                  type="radio"
                  name="model"
                  checked={settings.model === m.id}
                  onChange={() => void save({ model: m.id })}
                />
                <span className="choice-label">{m.label}</span>
                <span className="choice-note">{m.note}</span>
              </label>
            ))}
          </fieldset>
          <label className="field">
            <span>Step budget: {settings.maxSteps} REA steps per teardown</span>
            <input
              type="range"
              min={10}
              max={120}
              step={5}
              value={settings.maxSteps}
              onChange={(e) => void save({ maxSteps: Number(e.target.value) })}
            />
          </label>
          <p className="hint">
            More steps go deeper and cost more. When the budget runs out the
            report is written from what was found.
          </p>
        </section>

        <section className="panel panel-wide">
          <h2>Analysis engines</h2>
          <p className="hint">
            REA reads app structure on its own. These free tools let it go into
            compiled code. Set the ones you've installed, then check.
          </p>
          <EnginePath
            label="Android tools (adb.exe)"
            value={settings.adbPath}
            onPick={() => void pick("adbPath")}
            onClear={() => void save({ adbPath: null })}
          />
          <EnginePath
            label="Ghidra folder"
            value={settings.ghidraDir}
            onPick={() => void pick("ghidraDir")}
            onClear={() => void save({ ghidraDir: null })}
          />
          <EnginePath
            label="jadx MCP jar"
            value={settings.jadxJar}
            onPick={() => void pick("jadxJar")}
            onClear={() => void save({ jadxJar: null })}
          />
          <div className="row">
            <button
              className="btn"
              disabled={checking}
              onClick={() => void runCheck()}
            >
              {checking ? "Checking…" : "Check engines"}
            </button>
          </div>
          {toolkitError && <p className="dock-error">{toolkitError}</p>}
          {checks && (
            <ul className="checks">
              {checks.map((c) => (
                <li key={c.name} className={c.ok ? "is-ok" : "is-missing"}>
                  <span className="check-mark" aria-hidden="true">
                    {c.ok ? "✓" : "–"}
                  </span>
                  <span className="check-name">{c.name}</span>
                  <span className="check-detail">
                    {c.ok ? c.detail : (c.remediation ?? c.detail)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </section>
  );
}

function EnginePath({
  label,
  value,
  onPick,
  onClear,
}: {
  label: string;
  value: string | null;
  onPick(): void;
  onClear(): void;
}) {
  return (
    <div className="engine">
      <span className="engine-label">{label}</span>
      <span className="engine-value" title={value ?? undefined}>
        {value ?? "Not set"}
      </span>
      <button className="btn btn-quiet" onClick={onPick}>
        {value ? "Change" : "Choose"}
      </button>
      {value && (
        <button className="btn btn-quiet" onClick={onClear}>
          Clear
        </button>
      )}
    </div>
  );
}
