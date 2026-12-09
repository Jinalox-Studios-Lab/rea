// The report library: one folder per teardown under the app's data folder.

import { app } from "electron";
import { randomUUID } from "node:crypto";
import { readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { ModelId, Report, ReportMeta, Target } from "../shared/types.js";
import { writeFileAtomic } from "./fsUtil.js";

const ID_RE = /^[0-9a-f-]{36}$/;

function root(): string {
  return join(app.getPath("userData"), "reports");
}

export function reportDir(id: string): string {
  if (!ID_RE.test(id)) throw new Error("Unknown report.");
  return join(root(), id);
}

const MetaSchema = z.object({
  id: z.string().regex(ID_RE),
  title: z.string(),
  target: z.object({
    label: z.string(),
    path: z.string(),
    source: z.enum(["windows", "android", "ios", "file"]),
    notes: z.array(z.string()),
  }),
  model: z.enum(["claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5"]),
  createdAt: z.string(),
  steps: z.number(),
  inputTokens: z.number(),
  outputTokens: z.number(),
  stopped: z.boolean(),
});

export function titleFrom(markdown: string, fallback: string): string {
  const m = /^# Teardown:\s*(.+)$/m.exec(markdown);
  return (m?.[1] ?? fallback).trim().slice(0, 200);
}

export async function saveReport(input: {
  target: Target;
  model: ModelId;
  markdown: string;
  steps: number;
  inputTokens: number;
  outputTokens: number;
  stopped: boolean;
}): Promise<ReportMeta> {
  const id = randomUUID();
  const meta: ReportMeta = {
    id,
    title: titleFrom(input.markdown, input.target.label),
    target: input.target,
    model: input.model,
    createdAt: new Date().toISOString(),
    steps: input.steps,
    inputTokens: input.inputTokens,
    outputTokens: input.outputTokens,
    stopped: input.stopped,
  };
  const dir = reportDir(id);
  await writeFileAtomic(join(dir, "report.md"), input.markdown);
  await writeFileAtomic(join(dir, "meta.json"), JSON.stringify(meta, null, 2));
  return meta;
}

export async function listReports(): Promise<ReportMeta[]> {
  const ids = await readdir(root()).catch(() => [] as string[]);
  const metas: ReportMeta[] = [];
  for (const id of ids) {
    if (!ID_RE.test(id)) continue;
    try {
      metas.push(
        MetaSchema.parse(
          JSON.parse(await readFile(join(root(), id, "meta.json"), "utf8")),
        ),
      );
    } catch {
      // skip a damaged entry rather than hide the whole library
    }
  }
  return metas.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function readReport(id: string): Promise<Report> {
  const dir = reportDir(id);
  const meta = MetaSchema.parse(
    JSON.parse(await readFile(join(dir, "meta.json"), "utf8")),
  );
  const markdown = await readFile(join(dir, "report.md"), "utf8");
  return { meta, markdown };
}

export async function removeReport(id: string): Promise<void> {
  await rm(reportDir(id), { recursive: true, force: true });
}
