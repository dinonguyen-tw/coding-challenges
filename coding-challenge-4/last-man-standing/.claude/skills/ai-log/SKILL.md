---
name: ai-log
description: Record evidence of how the team worked with AI in docs/ai-log.md - fill the human column after each change and log AI mistakes with how they were caught. Use after every rule change, or when the user mentions an AI mistake.
---

# AI log (7 points of the submission + the AI part of the presentation)

The brief asks: what you gave the assistant, what it did, what you did, how you checked it, and one mistake it made and how you found it.

1. Open `docs/ai-log.md`. Find rows with `TODO human`. (`wf.sh record` and `wf.sh fail` move mid-change rows there from `.ai-runs/<id>/ai-log-rows.md`.)
2. For each, ask the user one question: "For <change id>, what did you check or change yourself?" Write their answer in their words. Never invent it.
3. Look for AI mistakes in `.ai-runs/<id>/`: a `gate-last.txt` with red rounds, a `review.json` with issues, a coder round that hit a hook block. For each real one, add a row to "Mistakes the AI made": what the AI did, which gate or test caught it, the fix, the commit.
4. Keep the "Instruction files" table in sync with `.claude/` and `AGENTS.md` if files were added.
5. Show the user the rows you added and ask before committing (`docs/` is a human path; commit as the user asks).
