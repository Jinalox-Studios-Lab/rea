# DECISIONS — JINALOX Teardown (Windows app on REA)

Owner: JINALOX Studios. Repo: Jinalox-Studios-Lab/rea (fork of morluto/rea, MIT).

| #   | Date       | Decision                                                                                                          | Why                                                                                                                |
| --- | ---------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| 1   | 2026-12-09 | Build a Windows desktop app that wraps REA; the PC does all analysis                                              | REA needs desktop tooling (Ghidra, jadx, adb); phones can't run it                                                 |
| 2   | 2026-12-09 | Phone support = Android over USB (adb pull) + iPhone via .ipa import                                              | Landon picked Android + iPhone; iOS App Store apps are FairPlay-encrypted, so the app detects encryption and warns |
| 3   | 2026-12-09 | AI engine = Claude API key, entered once, stored with Electron safeStorage (Windows DPAPI)                        | Landon picked API key; key never reaches the UI process                                                            |
| 4   | 2026-12-09 | Stack: Electron 45 + React + Vite + TypeScript; REA runs on Electron's bundled Node 24 (ELECTRON_RUN_AS_NODE)     | One installer, no separate Node install; REA requires Node ^24.22.1                                                |
| 5   | 2026-12-09 | REA MCP in hot-cold catalog mode; agent loop refreshes tools each turn                                            | 264 tools; loading all upfront wastes tokens                                                                       |
| 6   | 2026-12-09 | Tool policy: static analysis auto-approved; 35 tools that execute targets or change devices need a per-call click | Teardown must never run or modify the target or phone without consent                                              |
| 7   | 2026-12-09 | Branded as a JINALOX Studios product, REA credited as MIT dependency; not presented as official REA               | REA README warns against look-alike forks                                                                          |
| 8   | 2026-12-09 | App code lives in `desktop/` in this repo; upstream REA files untouched                                           | Keeps fork mergeable with upstream                                                                                 |
