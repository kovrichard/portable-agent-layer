import { forgetSilver, readSilver, type SilverWindow } from "../silver/silver";
import { SILVER_TABLES, silverTableNamed } from "../silver/tables";
import { group, leaf, UsageError } from "../tools/lib/command";

export const windowLabel = (window: SilverWindow) =>
  window === "all" ? "all of bronze" : `last ${window.days} days`;

function listTables(): number {
  for (const table of SILVER_TABLES) {
    console.log(`${table.name} — ${table.summary} (${windowLabel(table.window)})`);
  }

  return 0;
}

function tablesNamed(names: string[]) {
  if (names.length === 0) return SILVER_TABLES;

  return names.map((name) => {
    const table = silverTableNamed(name);
    if (!table) throw new UsageError(`no silver table is named ${name}`);

    return table;
  });
}

function rebuild(names: string[]): number {
  for (const table of tablesNamed(names)) {
    forgetSilver(table.name);
    readSilver(table);
    console.log(`Rebuilt ${table.name} from bronze`);
  }

  return 0;
}

export const silverCommand = group({
  summary: "Tables built from bronze that every report reads",
  details:
    "Silver owns nothing: each table is rebuilt from bronze when bronze changes, and deleting one loses nothing.",
  fallback: "list",
  commands: {
    list: leaf({
      summary: "Every silver table and the window it reads",
      run: listTables,
    }),
    rebuild: leaf({
      summary:
        "Forget a table's files and build it again from bronze (default: every table)",
      args: "[table...]",
      run: ({ positionals }) => rebuild(positionals),
    }),
  },
});
