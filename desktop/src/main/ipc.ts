// Every renderer → main call goes through here. Inputs are validated with zod
// because the renderer is treated as untrusted: it displays text that came
// out of the app being torn down.

import { BrowserWindow, dialog, ipcMain, shell } from "electron";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { marked } from "marked";
import { z } from "zod";
import type { TeardownEvent } from "../shared/types.js";
import { runTeardown } from "./agent.js";
import { describePath, withApkSignature } from "./finder/describe.js";
import { listDevices, listPackages, pullPackage } from "./finder/android.js";
import { importIpa } from "./finder/ipa.js";
import { listWindowsApps } from "./finder/windows.js";
import {
  listReports,
  readReport,
  removeReport,
  reportDir,
  saveReport,
} from "./reports.js";
import {
  clearApiKey,
  getPublicSettings,
  getSettings,
  readApiKey,
  setApiKey,
  updateSettings,
} from "./settings.js";
import { checkToolkit } from "./toolkit.js";
import Anthropic from "@anthropic-ai/sdk";

const PathSchema = z.string().min(1).max(32_767);
const TargetSchema = z
  .object({
    label: z.string().min(1).max(500),
    path: PathSchema,
    source: z.enum(["windows", "android", "ios", "file"]),
    notes: z.array(z.string().max(2000)).max(20),
  })
  .strict();
const IdSchema = z.string().min(1).max(100);

interface ActiveRun {
  controller: AbortController;
  approvals: Map<string, (allow: boolean) => void>;
}
let active: ActiveRun | null = null;

function engines(s: Awaited<ReturnType<typeof getSettings>>) {
  return { ghidraDir: s.ghidraDir, jadxJar: s.jadxJar, adbPath: s.adbPath };
}

/** Only the app's own window may call these handlers. */
function handle<T>(
  channel: string,
  fn: (...args: unknown[]) => Promise<T> | T,
): void {
  ipcMain.handle(channel, async (event, ...args) => {
    const sender = BrowserWindow.fromWebContents(event.sender);
    if (
      !sender ||
      !event.senderFrame ||
      !event.senderFrame.url.startsWith("file://")
    ) {
      throw new Error("Blocked: request from an unexpected page.");
    }
    return fn(...args);
  });
}

export function registerIpc(getWindow: () => BrowserWindow | null): void {
  const send = (event: TeardownEvent) =>
    getWindow()?.webContents.send("teardown:event", event);

  // Settings
  handle("settings:get", () => getPublicSettings());
  handle("settings:update", (patch) => updateSettings(patch));
  handle("settings:setApiKey", (key) => setApiKey(key));
  handle("settings:clearApiKey", () => clearApiKey());
  handle("settings:testApiKey", async () => {
    const key = await readApiKey();
    if (!key) return { ok: false, message: "No API key saved yet." };
    try {
      const s = await getSettings();
      await new Anthropic({ apiKey: key, maxRetries: 1 }).messages.create({
        model: s.model,
        max_tokens: 1,
        messages: [{ role: "user", content: "ok" }],
      });
      return { ok: true, message: "Claude accepted the key." };
    } catch (error) {
      return {
        ok: false,
        message: `Claude rejected the key: ${(error as Error).message}`,
      };
    }
  });
  handle("settings:pickFolder", async () => {
    const r = await dialog.showOpenDialog(getWindow()!, {
      properties: ["openDirectory"],
    });
    return r.canceled ? null : (r.filePaths[0] ?? null);
  });
  handle("settings:pickFile", async (filters) => {
    const f = z
      .array(
        z.object({
          name: z.string().max(100),
          extensions: z.array(z.string().max(20)).max(20),
        }),
      )
      .max(10)
      .parse(filters);
    const r = await dialog.showOpenDialog(getWindow()!, {
      properties: ["openFile"],
      filters: f,
    });
    return r.canceled ? null : (r.filePaths[0] ?? null);
  });

  // Finder
  handle("finder:windowsApps", () => listWindowsApps());
  handle("finder:androidDevices", async () =>
    listDevices((await getSettings()).adbPath),
  );
  handle("finder:androidPackages", async (serial, includeSystem) =>
    listPackages(
      (await getSettings()).adbPath,
      z.string().max(128).parse(serial),
      z.boolean().parse(includeSystem),
    ),
  );
  handle("finder:androidPull", async (serial, pkg) =>
    pullPackage(
      (await getSettings()).adbPath,
      z.string().max(128).parse(serial),
      z.string().max(255).parse(pkg),
    ),
  );
  handle("finder:importIpa", (path) => importIpa(PathSchema.parse(path)));
  handle("finder:describePath", (path, source) =>
    describePath(
      PathSchema.parse(path),
      z.enum(["windows", "file"]).optional().parse(source),
    ),
  );
  handle("finder:pickTarget", async () => {
    const r = await dialog.showOpenDialog(getWindow()!, {
      title: "Pick an app to tear down",
      properties: ["openFile"],
      filters: [
        {
          name: "Apps and libraries",
          extensions: [
            "exe",
            "dll",
            "msi",
            "msix",
            "appx",
            "apk",
            "aab",
            "xapk",
            "ipa",
            "asar",
            "jar",
            "so",
            "dylib",
            "wasm",
          ],
        },
        { name: "All files", extensions: ["*"] },
      ],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    return withApkSignature(
      await describePath(r.filePaths[0]),
      engines(await getSettings()),
    );
  });

  // Teardown
  handle("teardown:start", async (rawTarget) => {
    if (active)
      throw new Error("A teardown is already running. Stop it first.");
    const target = TargetSchema.parse(rawTarget);
    const settings = await getSettings();
    const apiKey = await readApiKey();
    if (!apiKey) throw new Error("Add your Claude API key in Setup first.");

    const run: ActiveRun = {
      controller: new AbortController(),
      approvals: new Map(),
    };
    active = run;
    void (async () => {
      try {
        const outcome = await runTeardown({
          apiKey,
          model: settings.model,
          maxSteps: settings.maxSteps,
          target,
          engines: engines(settings),
          signal: run.controller.signal,
          emit: send,
          requestApproval: (tool, reason, input) =>
            new Promise<boolean>((resolve) => {
              const requestId = randomUUID();
              const timer = setTimeout(() => finish(false), 10 * 60_000);
              const finish = (allow: boolean) => {
                clearTimeout(timer);
                run.approvals.delete(requestId);
                resolve(allow);
              };
              run.approvals.set(requestId, finish);
              run.controller.signal.addEventListener(
                "abort",
                () => finish(false),
                { once: true },
              );
              send({ type: "approval", requestId, tool, reason, input });
            }),
        });
        const meta = await saveReport({
          target,
          model: settings.model,
          ...outcome,
        });
        send({ type: "done", reportId: meta.id });
      } catch (error) {
        send({ type: "error", message: (error as Error).message });
      } finally {
        for (const finish of run.approvals.values()) finish(false);
        if (active === run) active = null;
      }
    })();
  });
  handle("teardown:stop", () => {
    active?.controller.abort();
  });
  handle("teardown:answerApproval", (requestId, allow) => {
    const id = IdSchema.parse(requestId);
    active?.approvals.get(id)?.(z.boolean().parse(allow));
  });

  // Reports
  handle("reports:list", () => listReports());
  handle("reports:read", (id) => readReport(IdSchema.parse(id)));
  handle("reports:remove", (id) => removeReport(IdSchema.parse(id)));
  handle("reports:reveal", (id) => {
    shell.showItemInFolder(join(reportDir(IdSchema.parse(id)), "report.md"));
  });
  handle("reports:exportMarkdown", async (id) => {
    const report = await readReport(IdSchema.parse(id));
    const r = await dialog.showSaveDialog(getWindow()!, {
      defaultPath: `${fileName(report.meta.title)}.md`,
      filters: [{ name: "Markdown", extensions: ["md"] }],
    });
    if (r.canceled || !r.filePath) return false;
    await writeFile(r.filePath, report.markdown, "utf8");
    return true;
  });
  handle("reports:exportPdf", async (id) => {
    const report = await readReport(IdSchema.parse(id));
    const r = await dialog.showSaveDialog(getWindow()!, {
      defaultPath: `${fileName(report.meta.title)}.pdf`,
      filters: [{ name: "PDF", extensions: ["pdf"] }],
    });
    if (r.canceled || !r.filePath) return false;
    await writeFile(
      r.filePath,
      await renderPdf(report.markdown, report.meta.title),
    );
    return true;
  });

  // Toolkit
  handle("toolkit:check", async () =>
    checkToolkit(engines(await getSettings())),
  );
}

/** "JINALOX Teardown - Slack 2026-12-09" style names, safe on Windows. */
function fileName(title: string): string {
  const date = new Date().toISOString().slice(0, 10);
  return `Teardown - ${title
    .replace(/[^A-Za-z0-9 ._-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80)} ${date}`;
}

/**
 * Print a report to PDF in a throwaway window with JavaScript off and a
 * Content-Security-Policy that blocks every network load, so report text
 * (which can quote strings from the torn-down app) cannot run or fetch anything.
 */
async function renderPdf(markdown: string, title: string): Promise<Buffer> {
  const body = await marked.parse(markdown, { async: true });
  const html = `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${escapeHtml(title)}</title>
<style>
body{font:11pt/1.55 "Segoe UI",Arial,sans-serif;color:#1d2326;margin:0;padding:0 4mm}
h1{font-size:20pt;margin:0 0 10pt;border-bottom:2pt solid #c8372d;padding-bottom:6pt}
h2{font-size:13pt;margin:18pt 0 6pt;color:#1d2326}
code,pre{font-family:Consolas,monospace;font-size:9.5pt;background:#eef1ef}
pre{padding:8pt;white-space:pre-wrap;word-break:break-word}
table{border-collapse:collapse}td,th{border:0.5pt solid #b9c0be;padding:3pt 6pt}
a{color:#1d2326}
footer{margin-top:24pt;font-size:8.5pt;color:#5c666b}
</style></head><body>${body}<footer>JINALOX Teardown · built on REA (MIT)</footer></body></html>`;
  const win = new BrowserWindow({
    show: false,
    webPreferences: {
      javascript: false,
      sandbox: true,
      contextIsolation: true,
      partition: "pdf-render",
      images: false,
    },
  });
  win.webContents.session.webRequest.onBeforeRequest((details, cb) =>
    cb({ cancel: !details.url.startsWith("data:") }),
  );
  try {
    await win.loadURL(
      `data:text/html;charset=utf-8,${encodeURIComponent(html)}`,
    );
    return await win.webContents.printToPDF({
      pageSize: "Letter",
      printBackground: true,
      margins: { top: 0.5, bottom: 0.5, left: 0.5, right: 0.5 },
    });
  } finally {
    win.destroy();
  }
}

function escapeHtml(s: string): string {
  return s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
}
