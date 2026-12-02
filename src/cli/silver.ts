import {
  forgetSilver,
  readSilver,
  type SilverWindow,
  verifySilver,
} from "../silver/silver";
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

function verify(names: string[]): number {
  const differing: string[] = [];

  for (const table of tablesNamed(names)) {
    const checks = verifySilver(table);
    const months = checks.filter((check) => !check.matches).map((check) => check.month);
    if (months.length > 0) differing.push(table.name);
    console.log(
      months.length === 0
        ? `${table.name}: matches bronze in every month (${checks.length})`
        : `${table.name}: ${months.join(", ")} differ from a build from bronze`
    );
  }

  if (differing.length === 0) return 0;
  console.log(`Build them again with: pal cli silver rebuild ${differing.join(" ")}`);

  return 1;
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
    verify: leaf({
      summary:
        "Check that every stored month equals a build from bronze alone (default: every table)",
      args: "[table...]",
      run: ({ positionals }) => verify(positionals),
    }),
  },
});
