#!/usr/bin/env bash
# Shared path policy. Usage: paths.sh <role> <relative-path>  -> exit 0 allowed, 1 denied (prints reason)
role="$1"; p="${2#./}"
deny() { echo "R5: role '$role' may not change '$p' ($1)"; exit 1; }
case "$p" in .ai-runs/*) exit 0 ;; esac   # workflow scratch (transcripts, agent replies) for every role
case "$p" in .DS_Store|*/.DS_Store) exit 0 ;; esac   # macOS Finder metadata, never part of the work
case "$role" in
  human) exit 0 ;;
  coder)
    case "$p" in src/*) exit 0 ;; *) deny "coder edits src/ only" ;; esac ;;
  main)   # the interactive Claude session outside a rule change
    case "$p" in src/*|docs/*) exit 0 ;; *) deny "the main session edits src/ and docs/ only; tests, data, spec and scripts belong to a human or the workflow" ;; esac ;;
  spec-test)
    case "$p" in
      tests/holdout/*) deny "holdout is human-only" ;;
      tests/*|spec/*|docs/rules.md) exit 0 ;;
      *) deny "spec-test edits tests/, spec/, docs/rules.md only" ;;
    esac ;;
  reviewer|normalize) deny "read-only role" ;;
  *) deny "unknown role" ;;
esac
