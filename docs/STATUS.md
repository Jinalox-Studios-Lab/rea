# STATUS — JINALOX Teardown

_Last updated: 2026-12-09_

## Current state

- REA fork builds; MCP server verified working (hot-cold catalog, on-demand tool loading).
- Windows app complete in `desktop/`: find an app (Windows list / file drop / Android USB / iPhone .ipa), Claude-driven teardown with live progress and per-step approval for any tool that would run or change the target, report library with PDF/Markdown export, Setup for the API key and analysis engines.
- Verified on Linux: typecheck clean, 26 unit tests pass, REA tool loop runs end-to-end on a real binary, packaging pipeline assembles and the bundled engine archive extracts and runs.

## iPhone decryption

- App Store .ipa binaries are FairPlay-encrypted; the key is device-bound and cannot be supplied to a PC app.
- v1 analyzes everything around the code and reports encryption status. Supplying an already-decrypted .ipa (decrypted on a jailbroken device) triggers a full code teardown automatically. A decrypt helper was considered and deferred (jailbreak-only, narrow value, terms/legal).

## Blockers

- Push to GitHub refused: Claude GitHub App not installed on Jinalox-Studios-Lab. Work is on local branch `windows-teardown-app`.
- Windows installer must be built on a Windows PC (`npm run dist:win`); electron-builder needs Windows/Wine to stamp the .exe.

## Next

- Install the Claude GitHub App so this branch can be pushed.
- Build the installer on the Windows PC and smoke-test a real teardown with a live API key.
- Optional: app icon/branding art; code-signing certificate for the installer.
