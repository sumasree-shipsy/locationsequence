---
description: Run the locationsequence (warehouse-3d) app locally
disable-model-invocation: true
allowed-tools: Bash(npm install*), Bash(npm run dev*), Bash(lsof *), Bash(kill *), Bash(ps aux*), Bash(curl *), Bash(pwd)
---

Project: this repo (`warehouse-3d`, a Vite + React 3D warehouse-picking-sequence viewer). This skill is **project-scoped** — it lives in this repo's own `.claude/skills/locationsequence/` folder, travels with the repo wherever it's cloned, and has no hardcoded machine-specific path.

**Before doing any code work on this project** (not just running it), read `references/architecture.md` in this skill folder — it documents the current hardcoded per-zone file structure (SH01 and PR01, each with their own layout file + view component + dispatch branch), notes from an earlier generic-engine attempt that was explicitly reverted (letter-prefixed rack/level/position codes, why section boundaries can't be auto-derived, a legacy pick-sequence quirk — useful if this direction is ever revisited), and a browser-automation gotcha about false-black screenshots. Skip it if you're only starting the dev server.

When this skill runs, always operate on **this repo's root** — the current working directory when the skill is invoked should already be inside it (that's what makes it project-scoped). If it isn't, `cd` into the repo first before running the steps below; do not substitute any other project.

Steps:

1. Confirm you're in the repo root: `pwd` should show a path ending in `locationsequence`, and `ls package.json` should exist. If not, `cd` into the repo first.
2. Check if a Vite dev server for this project is already running: `ps aux | grep "$(pwd)/node_modules/.bin/vite" | grep -v grep`. If one is already up, skip straight to step 5 and report its existing URL instead of starting a new one.
3. `npm install --no-audit --no-fund` (fast no-op if already installed — always run it so a stale `node_modules` doesn't silently break the app).
4. Start the dev server in the background: `npm run dev > /tmp/locationsequence-vite.log 2>&1 &` then wait ~2-3 seconds and read `/tmp/locationsequence-vite.log` to get the assigned local URL (Vite auto-picks a free port, e.g. 5173/5174/5175...).
5. Verify it's actually serving: `curl -s -o /dev/null -w "%{http_code}" <url>` should return 200.
6. Report the local URL to the user (e.g. `http://localhost:5175`) so they can open it in a browser.

Do not attempt to modify, migrate, or sync files from Google Drive as part of this skill — that was a one-time setup task specific to how this project was first assembled. This skill's only job is to get the already-present local code running and reachable.
