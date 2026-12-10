# JINALOX Teardown

A Windows desktop app that finds an app and takes it apart, then explains how it works in plain English. Built by JINALOX Studios on top of [REA](https://github.com/morluto/rea) (MIT), which does the reverse-engineering; Claude drives REA and writes the report.

Everything runs on your own PC. Your Claude API key is encrypted with your Windows account and never leaves the machine except to call Claude. The app has no network access of its own, a locked-down UI, and REA only ever reads apps — it never runs or changes them without a per-step click from you.

## What it can tear down

- **Apps installed on this PC** — pick from the list, or drop any `.exe`, `.dll`, `.apk`, `.ipa`, `.asar` or app folder.
- **Android phones** — connect by USB with USB debugging on; the app pulls the chosen app's APK(s) and tears them down.
- **iPhone apps** — supply the app's `.ipa`. App Store copies are encrypted by Apple (see below); the app detects this, covers everything it can, and says what it couldn't see.

## Analysis engines (optional, free, bring-your-own)

Out of the box REA reads file structure, formats, resources, signatures, strings and security flags. To go into compiled code, install the free engines and point the app at them in **Setup → Analysis engines**:

- **Ghidra** — native code (`.exe`, `.dll`, `.so`, Mach-O). Set the install folder.
- **jadx (headless MCP jar)** — Android/Java code. Set the jar path.
- **Android platform-tools (adb)** — required for pulling apps off a phone.

Per REA's rules these are never auto-installed. The app's **Check engines** button runs `rea doctor` and shows exactly what's set up.

## Build the Windows installer (run on Windows)

Requires Node 24+ and npm. From the repo root:

```powershell
npm ci
npm run build                       # build REA itself
cd desktop
npm ci
npm run dist:win                    # build app, stage REA, make the installer
```

The installer lands in `desktop/release/` as `JINALOX-Teardown-<version>-Setup.exe`.

`npm run dist:win` runs three steps: `npm run build` (bundles the Electron app), `node scripts/stage-rea.mjs` (packs the built REA engine into `vendor/rea-engine.tar`), then `electron-builder --win`. The engine archive ships in the installer and is unpacked once on first launch. The installer cannot be produced on Linux — electron-builder needs Windows (or Wine) to stamp the executable.

## Develop

```powershell
cd desktop
npm start        # build once and launch
```

In development the app runs REA straight from the repo checkout (`../scripts/rea.mjs`), so no staging is needed. Set `TEARDOWN_REA_LAUNCHER` to override the launcher path.

```powershell
npm run typecheck
npm test
```

## How it's wired

- **Main process** (`src/main`) — owns all system access and the API key. Spawns REA as an MCP server on Electron's bundled Node (`ELECTRON_RUN_AS_NODE`), runs the Claude tool loop (`agent.ts`), and enforces the tool policy (`policy.ts`): static analysis runs freely, anything that would execute or modify the target or a device waits for your approval.
- **Preload** (`src/preload`) — a fixed, typed bridge; the UI never touches Node or IPC directly.
- **Renderer** (`src/renderer`) — React UI, sandboxed, no network, strict CSP. Report text is sanitized before display because it can quote strings from the app being examined.

Reports are saved under the app's user-data folder and can be exported to PDF or Markdown.
