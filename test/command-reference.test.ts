import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { commandReference, commandReferenceJson } from "../src/cli/command-reference";
import { group, leaf } from "../src/tools/lib/command";

const SHIPPED = resolve(import.meta.dir, "..", "assets", "cli", "commands.json");

test("the shipped command reference matches the command tree; run `bun run cli-reference` when it does not", () => {
  expect(JSON.parse(readFileSync(SHIPPED, "utf-8"))).toEqual(
    JSON.parse(commandReferenceJson())
  );
});

describe("a command as data", () => {
  const tree = group({
    summary: "Root",
    aliases: { ls: "list" },
    commands: {
      list: leaf({
        summary: "List them",
        args: "[name]",
        details: "Longer text.",
        options: {
          json: { type: "boolean", description: "Print JSON" },
          days: { type: "string", short: "d", value: "n", description: "How far back" },
        },
        run: () => undefined,
      }),
      bare: leaf({ summary: "No arguments", run: () => undefined }),
    },
  });

  test("keeps names, summaries, arguments, options and aliases, and no handler", () => {
    expect(commandReference("pal cli demo", tree)).toEqual({
      name: "pal cli demo",
      summary: "Root",
      aliases: { ls: "list" },
      commands: [
        {
          name: "list",
          summary: "List them",
          details: "Longer text.",
          args: "[name]",
          options: [
            { name: "json", type: "boolean", description: "Print JSON" },
            {
              name: "days",
              short: "d",
              type: "string",
              value: "n",
              description: "How far back",
            },
          ],
        },
        { name: "bare", summary: "No arguments" },
      ],
    });
  });
});
