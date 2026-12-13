---
name: setup
description: First-time setup of the CC4 harness - install dependencies, git hooks, and prove the harness works. Use when the session status says SETUP NEEDED, or the user asks to set up or reinstall.
---

# Setup

1. Check the data: `ls data examples load 2>/dev/null || ls ../data ../examples ../load`. If neither exists, ask the user to copy `data/`, `examples/` and `load/` from the challenge folder and stop.
2. `make install`
3. `git rev-parse --git-dir`. If this is not a git repository, tell the user the workflow needs one (red/green commits are the TDD evidence) and stop.
4. `make hooks`
5. `make selftest`. Expect `selftest: 31 ok, 0 failed`. If anything fails, show the failing lines and stop.
6. Run the `status` skill and tell the user the next step.
