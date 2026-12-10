import { useEffect, useRef, useState } from "react";
import type { RunState } from "../App";
import { api } from "../api";
import { compactNumber, humanizeTool, SOURCE_LABEL } from "../format";
import { Markdown } from "../Markdown";
import { SignatureBanner } from "../SignatureBanner";

const STATE_LABEL = {
  running: "working",
  done: "done",
  error: "failed",
  denied: "declined",
  waiting: "needs you",
} as const;

export function RunScreen({
  run,
  onFind,
  onOpenReport,
}: {
  run: RunState;
  onFind(): void;
  onOpenReport(id: string): void;
}) {
  const trayEnd = useRef<HTMLLIElement>(null);
  const [elapsed, setElapsed] = useState(0);

  useEffect(
    () => trayEnd.current?.scrollIntoView({ block: "nearest" }),
    [run.parts.length],
  );
  useEffect(() => {
    if (!run.running || !run.startedAt) return;
    const t = setInterval(
      () => setElapsed(Math.floor((Date.now() - run.startedAt!) / 1000)),
      1000,
    );
    return () => clearInterval(t);
  }, [run.running, run.startedAt]);

  if (!run.target) {
    return (
      <section className="screen">
        <header className="screen-head">
          <h1>No teardown yet</h1>
          <p className="lede">
            Pick an app and the teardown happens here, step by step.
          </p>
        </header>
        <button className="btn btn-primary" onClick={onFind}>
          Find an app
        </button>
      </section>
    );
  }

  const isReport = /^# Teardown:/m.test(run.narration);

  return (
    <section className="screen run">
      <header className="run-head">
        <div>
          <p className="run-source">{SOURCE_LABEL[run.target.source]}</p>
          <h1>{run.target.label}</h1>
        </div>
        <dl className="gauges">
          <div>
            <dt>Parts removed</dt>
            <dd>{run.parts.length}</dd>
          </div>
          <div>
            <dt>Tokens</dt>
            <dd>{compactNumber(run.inputTokens + run.outputTokens)}</dd>
          </div>
          <div>
            <dt>Time</dt>
            <dd>
              {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}
            </dd>
          </div>
        </dl>
        {run.running ? (
          <button className="btn" onClick={() => void api.teardown.stop()}>
            Stop
          </button>
        ) : run.reportId ? (
          <button
            className="btn btn-primary"
            onClick={() => onOpenReport(run.reportId!)}
          >
            Open report
          </button>
        ) : (
          <button className="btn" onClick={onFind}>
            Find another app
          </button>
        )}
      </header>

      {run.target.signature && (
        <SignatureBanner signature={run.target.signature} />
      )}

      <div className="bench">
        <ol className="tray" aria-label="Parts removed">
          {run.parts.length === 0 && (
            <li className="tray-empty">
              {run.running
                ? "Getting the first part loose…"
                : "No parts were removed."}
            </li>
          )}
          {run.parts.map((p) => (
            <li key={p.id} className={`part is-${p.state}`}>
              <span className="callout" aria-hidden="true">
                {p.n}
              </span>
              <span className="leader" aria-hidden="true" />
              <span className="part-body">
                <span className="part-name">{humanizeTool(p.name)}</span>
                {p.summary && <span className="part-detail">{p.summary}</span>}
              </span>
              <span className="part-state">{STATE_LABEL[p.state]}</span>
            </li>
          ))}
          <li ref={trayEnd} aria-hidden="true" />
        </ol>

        <div className="notes" aria-live="polite">
          <p className={`run-status${run.running ? " is-live" : ""}`}>
            {run.error ? "Stopped with a problem" : run.status}
          </p>
          {run.error ? (
            <div className="error-block">
              <p>{run.error}</p>
            </div>
          ) : isReport ? (
            <Markdown
              source={run.narration.slice(
                run.narration.search(/^# Teardown:/m),
              )}
            />
          ) : run.narration ? (
            <Markdown className="prose prose-thinking" source={run.narration} />
          ) : null}
        </div>
      </div>

      {run.approval && (
        <div
          className="scrim"
          role="dialog"
          aria-modal="true"
          aria-labelledby="approve-title"
        >
          <div className="sheet">
            <h2 id="approve-title">Allow this step?</h2>
            <p>
              The teardown wants to use{" "}
              <strong>{humanizeTool(run.approval.tool)}</strong>, which{" "}
              {run.approval.reason}. Everything else so far only read the app.
            </p>
            <pre className="sheet-input">{run.approval.input}</pre>
            <div className="row row-end">
              <button
                className="btn"
                autoFocus
                onClick={() =>
                  void api.teardown.answerApproval(
                    run.approval!.requestId,
                    false,
                  )
                }
              >
                Skip this step
              </button>
              <button
                className="btn btn-danger"
                onClick={() =>
                  void api.teardown.answerApproval(
                    run.approval!.requestId,
                    true,
                  )
                }
              >
                Allow once
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
