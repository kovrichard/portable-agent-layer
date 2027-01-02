import { describe, expect, test } from "bun:test";
import type { AgentType } from "../src/core/agent";
import { modelChars, modelCharsOfPrinted } from "../src/core/hook-model-text";

const chars = (
  agent: AgentType,
  event: string | null,
  reply: object | string,
  transformedPrompt?: string
) =>
  modelChars({
    agent,
    event,
    stdout: typeof reply === "string" ? reply : JSON.stringify(reply),
    transformedPrompt,
  });

const rtkReply = {
  hookSpecificOutput: {
    hookEventName: "PreToolUse",
    permissionDecision: "allow",
    permissionDecisionReason: "RTK auto-rewrite",
    updatedInput: { command: "rtk git status" },
  },
};

describe("what Claude Code hands its model from a hook's output", () => {
  test("nothing of a reply that only steers the program", () => {
    expect(chars("claude", "PreToolUse", `${JSON.stringify(rtkReply)}\n`)).toBe(0);
    expect(
      chars("claude", "PostToolUse", {
        continue: false,
        suppressOutput: true,
        systemMessage: "for the user",
      })
    ).toBe(0);
  });

  test("the additionalContext of any event, without its envelope", () => {
    const reply = (hookEventName: string) => ({
      hookSpecificOutput: { hookEventName, additionalContext: 'a\n"b"' },
    });

    expect(chars("claude", "PostToolUse", reply("PostToolUse"))).toBe(5);
    expect(chars("claude", "UserPromptSubmit", reply("UserPromptSubmit"))).toBe(5);
    expect(chars("vscode", "UserPromptSubmit", reply("UserPromptSubmit"))).toBe(5);
  });

  test("a block's reason once, though the reply spells it twice", () => {
    const denied = {
      decision: "block",
      reason: "no",
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: "no",
      },
    };

    expect(chars("claude", "PreToolUse", denied)).toBe(2);
    expect(chars("claude", "Stop", { decision: "block", reason: "go on" })).toBe(5);
  });

  test("not the reason of a blocked prompt, which only the user sees", () => {
    const blocked = { decision: "block", reason: "secret in prompt" };

    expect(chars("claude", "UserPromptSubmit", blocked)).toBe(0);
  });

  test("plain text on the two events that pass it on, and on no other", () => {
    expect(chars("claude", "SessionStart", "hello")).toBe(5);
    expect(chars("claude", "UserPromptSubmit", "hello\n")).toBe(6);
    expect(chars("claude", "Stop", "\x1b]0;claude\x07")).toBe(0);
    expect(chars("claude", "PreToolUse", "hello")).toBe(0);
    expect(chars("claude", null, "hello")).toBe(0);
  });

  test("nothing of an object it cannot parse", () => {
    expect(chars("claude", "SessionStart", "{not json}")).toBe(0);
  });

  test("a preview of a text over its 10,000-character cap", () => {
    expect(chars("claude", "SessionStart", "x".repeat(10_000))).toBe(10_000);
    expect(chars("claude", "SessionStart", "x".repeat(10_001))).toBe(2_000);
  });
});

describe("what the other agents hand their model", () => {
  test("Codex: as Claude Code", () => {
    expect(chars("codex", "PreToolUse", rtkReply)).toBe(0);
    expect(
      chars("codex", "SessionStart", {
        hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: "abc" },
      })
    ).toBe(3);
  });

  test("Cursor: added context and follow-ups, never a changed command or a user message", () => {
    const rewritten = {
      continue: true,
      permission: "allow",
      updated_input: { command: "rtk ls" },
    };

    expect(chars("cursor", "preToolUse", rewritten)).toBe(0);
    expect(chars("cursor", "sessionStart", { additional_context: "abc" })).toBe(3);
    expect(chars("cursor", "stop", { followup_message: "next" })).toBe(4);
    expect(
      chars("cursor", "preToolUse", {
        permission: "deny",
        user_message: "blocked",
        agent_message: "no",
      })
    ).toBe(2);
    expect(
      chars("cursor", "preToolUse", { permission: "allow", agent_message: "unused" })
    ).toBe(0);
  });

  test("Cursor: no context before a prompt, where its documentation names no such field", () => {
    expect(chars("cursor", "beforeSubmitPrompt", { additional_context: "abc" })).toBe(0);
  });

  test("Copilot: added context and refusals, never changed arguments", () => {
    expect(
      chars("copilot", "preToolUse", {
        permissionDecision: "allow",
        permissionDecisionReason: "rewritten",
        modifiedArgs: { command: "rtk ls" },
      })
    ).toBe(0);
    expect(chars("copilot", "sessionStart", { additionalContext: "abc" })).toBe(3);
    expect(
      chars("copilot", "preToolUse", {
        permissionDecision: "deny",
        permissionDecisionReason: "no",
      })
    ).toBe(2);
    expect(chars("copilot", "agentStop", { decision: "block", reason: "more" })).toBe(4);
  });

  test("Copilot: only what was added to the prompt it hands back", () => {
    const reply = { modifiedTransformedPrompt: "the user's words\n\nadded" };

    expect(chars("copilot", "userPromptTransformed", reply, "the user's words")).toBe(7);
  });

  test("Antigravity: injected steps and the reason of a decision", () => {
    expect(
      chars("antigravity", "PreInvocation", { injectSteps: [{ userMessage: "abc" }] })
    ).toBe(3);
    expect(chars("antigravity", "Stop", { decision: "continue", reason: "more" })).toBe(
      4
    );
    expect(chars("antigravity", "PostToolUse", {})).toBe(0);
  });

  test("opencode: nothing, as its plugin reads no hook output", () => {
    expect(chars("opencode", "PreToolUse", "hello")).toBe(0);
  });
});

describe("the model's share of a run that only recorded its whole output", () => {
  test("is the whole of what Claude Code took as plain text, up to its cap", () => {
    expect(modelCharsOfPrinted("claude", "UserPromptSubmit", 620)).toBe(620);
    expect(modelCharsOfPrinted("claude", "SessionStart", 12_000)).toBe(2_000);
  });

  test("is the preview for a long text after a tool or at a stop too", () => {
    expect(modelCharsOfPrinted("claude", "PostToolUse", 12_000)).toBe(2_000);
    expect(modelCharsOfPrinted("claude", "Stop", 24_000)).toBe(2_000);
  });

  test("leaves the envelope out of a post-tool reply, which was never anything else", () => {
    const printed = JSON.stringify({
      hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: "abc" },
    }).length;

    expect(modelCharsOfPrinted("claude", "PostToolUse", printed)).toBe(3);
  });

  test("is a stop's reason, which its reply spells twice, and nothing of a tab title", () => {
    const reason = "go on";
    const printed = JSON.stringify({
      decision: "block",
      reason,
      hookSpecificOutput: { hookEventName: "Stop", decision: "block", reason },
    }).length;

    expect(modelCharsOfPrinted("claude", "Stop", printed)).toBe(5);
    expect(modelCharsOfPrinted("claude", "Stop", "\x1b]0;claude\x07".length)).toBe(0);
  });

  test("is unknown where a reply could steer the program", () => {
    expect(modelCharsOfPrinted("claude", "PreToolUse", 130)).toBeNull();
    expect(modelCharsOfPrinted("claude", null, 130)).toBeNull();
    expect(modelCharsOfPrinted("cursor", "UserPromptSubmit", 236)).toBeNull();
  });

  test("is nothing when nothing was printed, whatever the agent", () => {
    expect(modelCharsOfPrinted("cursor", "preToolUse", 0)).toBe(0);
  });
});
