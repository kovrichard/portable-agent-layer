import type { Command, OptionSpecs } from "../tools/lib/command";
import { cliTree } from "./tree";

interface OptionReference {
  name: string;
  short?: string;
  type: "string" | "boolean";
  value?: string;
  multiple?: boolean;
  description: string;
}

export interface CommandReference {
  name: string;
  summary: string;
  details?: string;
  args?: string;
  options?: OptionReference[];
  aliases?: Record<string, string>;
  commands?: CommandReference[];
}

function optionReferences(options: OptionSpecs = {}): OptionReference[] {
  return Object.entries(options).map(([name, spec]) => ({
    name,
    ...(spec.short ? { short: spec.short } : {}),
    type: spec.type,
    ...(spec.value ? { value: spec.value } : {}),
    ...(spec.multiple ? { multiple: true } : {}),
    description: spec.description,
  }));
}

/** The command tree as data, for the docs site: names, summaries, arguments and options, no handlers. */
export function commandReference(name: string, command: Command): CommandReference {
  const shared = {
    name,
    summary: command.summary,
    ...(command.details ? { details: command.details } : {}),
  };

  if (command.kind === "leaf") {
    const options = optionReferences(command.options);

    return {
      ...shared,
      ...(command.args ? { args: command.args } : {}),
      ...(options.length > 0 ? { options } : {}),
    };
  }

  return {
    ...shared,
    ...(command.aliases ? { aliases: command.aliases } : {}),
    commands: Object.entries(command.commands).map(([child, sub]) =>
      commandReference(child, sub)
    ),
  };
}

/** What assets/cli/commands.json holds; the tree is built without its admin handlers, which only run. */
export function commandReferenceJson(): string {
  return `${JSON.stringify(commandReference("pal cli", cliTree({} as never)), null, 2)}\n`;
}
