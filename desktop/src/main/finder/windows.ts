// Lists the apps installed on this Windows PC: classic desktop programs from
// the registry's Uninstall keys, plus Microsoft Store (AppX/MSIX) packages.

import { existsSync, statSync } from "node:fs";
import { win32 as winPath } from "node:path";
import type { InstalledApp } from "../../shared/types.js";
import { run } from "../exec.js";

const SCRIPT = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$keys = @(
  'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
  'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*',
  'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*'
)
$desktop = Get-ItemProperty $keys | Where-Object { $_.DisplayName -and -not $_.SystemComponent -and -not $_.ParentKeyName } | ForEach-Object {
  [pscustomobject]@{ kind = 'desktop'; name = [string]$_.DisplayName; version = [string]$_.DisplayVersion; publisher = [string]$_.Publisher; location = [string]$_.InstallLocation; icon = [string]$_.DisplayIcon }
}
$store = Get-AppxPackage | Where-Object { -not $_.IsFramework -and $_.SignatureKind -ne 'System' } | ForEach-Object {
  [pscustomobject]@{ kind = 'store'; name = [string]$_.Name; version = [string]$_.Version; publisher = [string]$_.Publisher; location = [string]$_.InstallLocation; icon = '' }
}
ConvertTo-Json -Compress -Depth 3 -InputObject @(@($desktop) + @($store))
`;

interface RawApp {
  kind: "desktop" | "store";
  name: string;
  version: string;
  publisher: string;
  location: string;
  icon: string;
}

export async function listWindowsApps(): Promise<InstalledApp[]> {
  if (process.platform !== "win32") {
    throw new Error(
      "Installed-app search works on Windows. Use “File or folder” to pick an app on this computer.",
    );
  }
  const { stdout } = await run(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "Bypass",
      "-Command",
      SCRIPT,
    ],
    { timeoutMs: 90_000 },
  );
  return parseWindowsApps(stdout, existsSync);
}

/** Exported for tests: turns PowerShell's JSON into de-duplicated, sorted apps. */
export function parseWindowsApps(
  json: string,
  exists: (p: string) => boolean,
): InstalledApp[] {
  const trimmed = json.trim();
  if (!trimmed) return [];
  const parsed: unknown = JSON.parse(trimmed);
  const rows = (Array.isArray(parsed) ? parsed : [parsed]) as Partial<RawApp>[];
  const seen = new Set<string>();
  const apps: InstalledApp[] = [];
  for (const row of rows) {
    const name = (row.name ?? "").trim();
    if (!name) continue;
    const key = `${name.toLowerCase()}|${(row.version ?? "").trim()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    apps.push({
      kind: row.kind === "store" ? "store" : "desktop",
      name,
      version: blankToNull(row.version),
      publisher: blankToNull(cleanPublisher(row.publisher ?? "")),
      path: bestPath(row.location ?? "", row.icon ?? "", exists),
    });
  }
  return apps.sort((a, b) =>
    a.name.localeCompare(b.name, "en", { sensitivity: "base" }),
  );
}

function blankToNull(v: string | undefined): string | null {
  const t = (v ?? "").trim();
  return t ? t : null;
}

/** Store publishers look like "CN=Microsoft Corporation, O=…"; keep the readable part. */
function cleanPublisher(p: string): string {
  const cn = /(?:^|,\s*)CN=("?)([^,"]+)\1/.exec(p);
  return cn ? cn[2] : p;
}

/** Install folder when known; otherwise the folder of the app's icon executable. */
export function bestPath(
  location: string,
  icon: string,
  exists: (p: string) => boolean,
): string | null {
  const loc = location
    .trim()
    .replace(/^"|"$/g, "")
    .replace(/[\\/]+$/, "");
  if (loc && exists(loc)) return loc;
  const iconPath = icon
    .trim()
    .replace(/^"|"$/g, "")
    .replace(/,\s*-?\d+$/, "")
    .replace(/^"|"$/g, "");
  if (iconPath && /\.exe$/i.test(iconPath) && exists(iconPath))
    return winPath.dirname(iconPath);
  return null;
}

export function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}
