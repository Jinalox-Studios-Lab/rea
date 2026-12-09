import { useEffect, useState } from "react";
import type { Report, ReportMeta } from "../../shared/types";
import { api, errorText } from "../api";
import { compactNumber, shortDate, SOURCE_LABEL } from "../format";
import { Markdown } from "../Markdown";
import { SignatureBanner } from "../SignatureBanner";

export function LibraryScreen({
  openId,
  onOpen,
}: {
  openId: string | null;
  onOpen(id: string | null): void;
}) {
  const [list, setList] = useState<ReportMeta[] | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const refresh = () => void api.reports.list().then(setList);
  useEffect(refresh, []);
  useEffect(() => {
    setConfirmDelete(false);
    setMessage(null);
    if (!openId) return setReport(null);
    api.reports.read(openId).then(setReport, (e) => setMessage(errorText(e)));
  }, [openId]);

  const act = async (job: () => Promise<boolean | void>, done: string) => {
    try {
      const ok = await job();
      if (ok !== false) setMessage(done);
    } catch (e) {
      setMessage(errorText(e));
    }
  };

  return (
    <section className="screen library">
      <div className="shelf">
        <h1>Reports</h1>
        {list && list.length === 0 && (
          <p className="hint">Finished teardowns land here. Nothing yet.</p>
        )}
        <ul className="shelf-list">
          {list?.map((m) => (
            <li key={m.id}>
              <button
                className={`shelf-item${openId === m.id ? " is-on" : ""}`}
                onClick={() => onOpen(m.id)}
              >
                <span className="shelf-title">{m.title}</span>
                <span className="shelf-meta">
                  {SOURCE_LABEL[m.target.source]}, {shortDate(m.createdAt)}
                  {m.stopped ? ", stopped early" : ""}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className="reader">
        {report ? (
          <>
            <div className="reader-bar">
              <span className="reader-facts">
                {report.meta.steps} steps,{" "}
                {compactNumber(
                  report.meta.inputTokens + report.meta.outputTokens,
                )}{" "}
                tokens,{" "}
                {report.meta.model
                  .replace("claude-", "Claude ")
                  .replace(/-(\d)-(\d)$/, " $1.$2")}
              </span>
              <div className="row">
                <button
                  className="btn"
                  onClick={() =>
                    void act(
                      () => api.reports.exportPdf(report.meta.id),
                      "Saved as PDF.",
                    )
                  }
                >
                  Save as PDF
                </button>
                <button
                  className="btn btn-quiet"
                  onClick={() =>
                    void act(
                      () => api.reports.exportMarkdown(report.meta.id),
                      "Saved as Markdown.",
                    )
                  }
                >
                  Save as Markdown
                </button>
                <button
                  className="btn btn-quiet"
                  onClick={() => void api.reports.reveal(report.meta.id)}
                >
                  Show in folder
                </button>
                {confirmDelete ? (
                  <button
                    className="btn btn-danger"
                    onClick={() =>
                      void act(async () => {
                        await api.reports.remove(report.meta.id);
                        onOpen(null);
                        refresh();
                      }, "Report deleted.")
                    }
                  >
                    Delete for good
                  </button>
                ) : (
                  <button
                    className="btn btn-quiet"
                    onClick={() => setConfirmDelete(true)}
                  >
                    Delete
                  </button>
                )}
              </div>
            </div>
            {message && (
              <p className="hint" role="status">
                {message}
              </p>
            )}
            <article className="paper">
              {report.meta.target.signature && (
                <SignatureBanner signature={report.meta.target.signature} />
              )}
              <Markdown source={report.markdown} />
            </article>
          </>
        ) : (
          <div className="pane-empty">
            <p>{message ?? "Open a report from the list."}</p>
          </div>
        )}
      </div>
    </section>
  );
}
