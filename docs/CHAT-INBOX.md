# CHAT-INBOX — decisions made in Claude Chat

- 2026-12-09: REA Project is tied to Jinalox-Studios-Lab/rea.
- 2026-12-09: Turn REA into a Windows app: tell it which app to locate and tear down; Android + iPhone as app sources; Claude API key as the AI engine. (See DECISIONS.md #1–8.)
- 2026-12-09: Decision — iPhone v1 ships analysis-around-the-code + auto-full-teardown on decrypted .ipa; no built-in decrypt helper (jailbreak-only). (DECISIONS.md context.)
- 2026-12-09: Built the full Windows app under desktop/. Verified: typecheck, 26 tests, REA loop on a real ELF, packaging + engine extraction. Branch windows-teardown-app (unpushed — GitHub App not installed on the org).
