import DOMPurify from "dompurify";
import { marked } from "marked";
import { useMemo } from "react";

DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (node.tagName === "A") {
    node.setAttribute("target", "_blank");
    node.setAttribute("rel", "noopener noreferrer");
  }
});

/** Renders report Markdown. Output is sanitized: report text can quote strings from the torn-down app. */
export function Markdown({
  source,
  className,
}: {
  source: string;
  className?: string;
}) {
  const html = useMemo(
    () =>
      DOMPurify.sanitize(
        marked.parse(source, { async: false, gfm: true }) as string,
        {
          FORBID_TAGS: [
            "img",
            "style",
            "form",
            "input",
            "button",
            "iframe",
            "svg",
            "math",
          ],
          FORBID_ATTR: ["style"],
        },
      ),
    [source],
  );
  return (
    <div
      className={className ?? "prose"}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
