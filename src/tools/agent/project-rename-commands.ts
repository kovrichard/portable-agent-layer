import { canonicalProjectName } from "../../progress/project-aliases";
import { type RenameOutcome, renameProject } from "../../progress/project-rename";
import { type Command, type Leaf, leaf } from "../lib/command";
import { fail, ok } from "./project-io";

const RENAME_REFUSALS: Record<Exclude<RenameOutcome, "renamed">, string> = {
  missing: "No project named",
  taken: "This name belongs to a project or is one's former name:",
  invalid: "Use lowercase letters, digits, hyphens, underscores, not",
};

function cmdRename(from: string, to: string): undefined {
  const outcome = renameProject(from, to);
  if (outcome === "missing") fail(`${RENAME_REFUSALS.missing} "${from}".`);

  if (outcome !== "renamed") fail(`${RENAME_REFUSALS[outcome]} "${to}".`);
  ok({ renamed: true, from, to });
}

export const renameCommands = {
  rename: leaf({
    summary: "Rename a project; the old name stays as an alias",
    args: "<name> <new-name>",
    run: ({ positionals: [from, to] }) => cmdRename(from, to),
  }),
};

/** A binding left under a former name must stay removable by that name. */
const TAKES_NAME_AS_TYPED = new Set(["unset-path"]);

function underCurrentName(command: Leaf): Leaf {
  return {
    ...command,
    run: (input) => {
      const [name, ...rest] = input.positionals;
      const positionals = name === undefined ? [] : [canonicalProjectName(name), ...rest];

      return command.run({ ...input, positionals });
    },
  };
}

/** Every command that takes a project name acts on its current name when given a former one. */
export function resolvingFormerNames(
  commands: Record<string, Command>
): Record<string, Command> {
  return Object.fromEntries(
    Object.entries(commands).map(([key, command]) => {
      if (command.kind === "group")
        return [key, { ...command, commands: resolvingFormerNames(command.commands) }];
      const takesName = command.args?.startsWith("<name>") ?? false;

      return [
        key,
        takesName && !TAKES_NAME_AS_TYPED.has(key) ? underCurrentName(command) : command,
      ];
    })
  );
}
