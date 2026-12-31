/**
 * settings.json through pal cli: the agent may not edit the file, and every
 * change is a decision in bronze (principle 5), its old and new value as event text.
 */

import { appendEvent } from "../bronze/events";
import {
  type PalSettingsData,
  raw as readSettings,
  write as writeSettings,
} from "../core/settings";
import { group, leaf, UsageError } from "../tools/lib/command";
import { readSettingsSchema, type SchemaNode, unknownSettingsKeys } from "./doctor/state";
import { schemaAt, settingsValueProblems } from "./settings-values";

type Tree = Record<string, unknown>;

const isTree = (value: unknown): value is Tree =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function valueAt(data: unknown, key: string): unknown {
  return key
    .split(".")
    .reduce<unknown>((node, part) => (isTree(node) ? node[part] : undefined), data);
}

export function withValueAt(data: Tree, key: string, value: unknown): Tree {
  const [head, ...rest] = key.split(".");
  const child = isTree(data[head]) ? (data[head] as Tree) : {};

  return {
    ...data,
    [head]: rest.length === 0 ? value : withValueAt(child, rest.join("."), value),
  };
}

/** JSON when it parses (true, 3, {"a":1}), the plain text otherwise. */
function parsedValue(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function newUnknownKeys(schema: SchemaNode, before: Tree, after: Tree): string[] {
  const known = new Set(unknownSettingsKeys(before, schema).map((k) => k.path));

  return unknownSettingsKeys(after, schema)
    .filter((k) => !known.has(k.path))
    .map((k) => (k.suggestion ? `${k.path} (did you mean ${k.suggestion}?)` : k.path));
}

function newValueProblems(schema: SchemaNode, before: Tree, after: Tree): string[] {
  const known = new Set(settingsValueProblems(before, schema));

  return settingsValueProblems(after, schema).filter((problem) => !known.has(problem));
}

/** What a key is for, its keys or default, and a command that sets it. */
function settingHelp(key: string, node: SchemaNode): string[] {
  const keys = Object.entries(node.properties ?? {}).map(
    ([name, child]) => `  ${key}.${name}: ${child.description ?? ""}`
  );
  const example = node.examples?.[0];

  return [
    ...(node.description ? [node.description] : []),
    ...(keys.length > 0 ? ["Keys:", ...keys] : []),
    ...(node.default !== undefined ? [`Default: ${JSON.stringify(node.default)}`] : []),
    ...(example !== undefined
      ? [`Example: pal cli settings set ${key} '${JSON.stringify(example)}'`]
      : []),
  ];
}

function helpFor(key: string): string[] {
  const schema = readSettingsSchema();
  const node = schema && schemaAt(schema, key);

  return node ? settingHelp(key, node) : [];
}

const looksLikeJson = (text: string) => /^\s*[[{]/.test(text);

function refuseShellMangledJson(key: string, text: string, value: unknown): void {
  if (typeof value !== "string" || !looksLikeJson(text)) return;

  throw new UsageError(
    [
      `${text} is not JSON, so ${key} was not changed. The shell removes double quotes it is not told to keep: wrap the whole value in single quotes.`,
      ...helpFor(key),
    ].join("\n")
  );
}

function refuseWhatTheSchemaRejects(key: string, before: Tree, after: Tree): void {
  const schema = readSettingsSchema();
  if (!schema) return;
  const unknown = newUnknownKeys(schema, before, after);
  if (unknown.length > 0) throw new UsageError(`unknown setting: ${unknown.join(", ")}`);
  const problems = newValueProblems(schema, before, after);
  if (problems.length > 0)
    throw new UsageError([problems.join("; "), ...helpFor(key)].join("\n"));
}

/** A set key as JSON; an unset one explained, so `get` shows what to set. */
export function shownSetting(key: string): string {
  const value = valueAt(readSettings(), key);
  if (value !== undefined) return JSON.stringify(value, null, 2);

  return [`${key} is not set.`, ...helpFor(key)].join("\n");
}

export function setSetting(
  key: string,
  text: string
): { previous: unknown; value: unknown } {
  const before = readSettings() as Tree;
  const value = parsedValue(text);
  refuseShellMangledJson(key, text, value);
  const after = withValueAt(before, key, value);
  refuseWhatTheSchemaRejects(key, before, after);
  const previous = valueAt(before, key);
  writeSettings(after as PalSettingsData);
  appendEvent("setting", { key, change: "set" }, { content: { value, previous } });

  return { previous, value };
}

export const settingsCommand = group({
  summary: "Read and change PAL's settings; each change is recorded",
  details:
    "set refuses a key PAL does not know, and a value of the wrong type or outside its range. Every change is recorded in the event log, so the settings file itself is not edited by hand.\n\nEvery key, its default and an example: https://pal.konvert7.com/docs/settings",
  commands: {
    get: leaf({
      summary: "Print one setting by its dotted key, or all of them",
      args: "[key]",
      run: ({ positionals: [key] }) =>
        console.log(key ? shownSetting(key) : JSON.stringify(readSettings(), null, 2)),
    }),
    set: leaf({
      summary: "Set one setting by its dotted key; the value is JSON when it parses",
      args: "<key> <value...>",
      run: ({ positionals: [key, ...value] }) =>
        console.log(
          JSON.stringify({ key, ...setSetting(key, value.join(" ")) }, null, 2)
        ),
    }),
  },
});
