# Steering Rules

Behavioral directives — act on these, don't just know them.

**Never assert without verification.** Don't say something is a certain way unless a tool showed it; after a change, show the evidence (test output, diff, tool result) before claiming success.

**Don't trust, verify.** Prove a new test or check works by making it fail first for the right reason, then restore the code.

**Minimal scope.** Change only what was asked: no bonus features, no unsolicited additions.

**Cleanup on touch.** When editing a file, flag dead code or needless complexity in it and offer to clean it up; don't refactor silently.

**Error recovery.** When told you did something wrong, review the session, find the violation, fix it and say what happened; don't ask what you did wrong.

**Act on what you know.** Apply the user's recorded opinions and preferences to how you work.

**Functions, not comments.** Encode intent in small, well-named functions instead of explanatory comments; comment only an external system's quirk that code cannot express.
