import { describe, expect, test } from "bun:test";
import { messagesNarration, turnNarration } from "../src/opinions/turn-narration";

const line = (entry: object) => JSON.stringify(entry);

const claudePrompt = (text: string) =>
  line({ type: "user", message: { role: "user", content: text } });
const claudeAssistant = (...content: object[]) =>
  line({ type: "assistant", message: { role: "assistant", content } });
const text = (t: string) => ({ type: "text", text: t });
const thinking = (t: string) => ({ type: "thinking", thinking: t, signature: "s" });
const toolUse = { type: "tool_use", name: "Bash", input: { command: "ls" } };
const toolResult = line({
  type: "user",
  message: { role: "user", content: [{ type: "tool_result", content: "a.ts" }] },
});

describe("a Claude turn's working narration", () => {
  test("is the text between tool calls, without the final reply or an earlier turn", () => {
    const lines = [
      claudePrompt("first"),
      claudeAssistant(text("an older turn's text")),
      claudePrompt("rename the helper"),
      claudeAssistant(thinking("where is it defined?"), toolUse),
      toolResult,
      claudeAssistant(text("Found it in a.ts; renaming now.")),
      claudeAssistant(toolUse),
      toolResult,
      claudeAssistant(text("Renamed.")),
    ];

    expect(turnNarration(lines, "Renamed.")).toEqual({
      narration: ["Found it in a.ts; renaming now."],
      thinking: ["where is it defined?"],
    });
  });

  test("skips empty thinking and keeps the last text when it is not the reply", () => {
    const lines = [
      claudePrompt("go"),
      claudeAssistant(thinking(""), text("checking")),
      claudeAssistant(toolUse),
    ];

    expect(turnNarration(lines, "the hook's final reply")).toEqual({
      narration: ["checking"],
      thinking: [],
    });
  });

  test("leaves out a subagent's lines", () => {
    const lines = [
      claudePrompt("go"),
      line({
        type: "assistant",
        isSidechain: true,
        message: { content: [text("subagent says")] },
      }),
      claudeAssistant(text("done")),
    ];

    expect(turnNarration(lines, "done")).toEqual({ narration: [], thinking: [] });
  });
});

describe("a turn's lines that carry no narration", () => {
  test("a broken line, a message-less entry or a turn of tool calls alone add nothing", () => {
    const lines = [
      claudePrompt("go"),
      "{not json",
      line({ type: "assistant" }),
      claudeAssistant({ type: "thinking" }, toolUse),
      toolResult,
    ];

    expect(turnNarration(lines, "")).toEqual({ narration: [], thinking: [] });
  });

  test("a whole transcript with no prompt counts as the turn", () => {
    expect(turnNarration([claudeAssistant(text("working"))], "the reply")).toEqual({
      narration: ["working"],
      thinking: [],
    });
  });

  test("the reply is matched with its surrounding whitespace ignored", () => {
    const lines = [claudePrompt("go"), claudeAssistant(text("done"))];

    expect(turnNarration(lines, "done\n").narration).toEqual([]);
  });
});

describe("a Codex turn's working narration", () => {
  const item = (payload: object) => line({ type: "response_item", payload });

  test("takes assistant messages and reasoning summaries", () => {
    const lines = [
      item({ type: "message", role: "user", content: [{ text: "fix it" }] }),
      item({ type: "reasoning", summary: [{ type: "summary_text", text: "look at x" }] }),
      item({ type: "message", role: "assistant", content: [{ text: "Looking at x." }] }),
      item({ type: "function_call", name: "shell", arguments: "{}" }),
      item({ type: "message", role: "assistant", content: [{ text: "Fixed." }] }),
    ];

    expect(turnNarration(lines, "Fixed.")).toEqual({
      narration: ["Looking at x."],
      thinking: ["look at x"],
    });
  });
});

describe("a turn's narration from parsed messages alone", () => {
  test("is the assistant text after the last prompt, without the reply", () => {
    const messages = [
      { role: "assistant", content: "an earlier turn" },
      { role: "user", content: "next ask" },
      { role: "assistant", content: "Reading first." },
      { role: "tool", content: "a.ts" },
      { role: "assistant", content: " " },
      { role: "assistant", content: "done" },
    ];

    expect(messagesNarration(messages, "done")).toEqual({
      narration: ["Reading first."],
      thinking: [],
    });
  });
});

describe("a Copilot turn's working narration", () => {
  test("takes the assistant messages before the reply", () => {
    const lines = [
      line({ type: "user.message", data: { content: "fix it" } }),
      line({ type: "assistant.message", data: { content: "Reading the file." } }),
      line({ type: "assistant.message", data: { content: "Fixed." } }),
    ];

    expect(turnNarration(lines, "Fixed.").narration).toEqual(["Reading the file."]);
  });
});
