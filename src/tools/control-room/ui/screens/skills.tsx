import { useState } from "react";
import type { SkillOrigin } from "../../../../context/skill-origin";
import type { SkillRow, SkillsPage, SkillWindow } from "../../skills";
import { Badge } from "../components/badge";
import { NativeSelect } from "../components/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../components/table";
import { clock } from "../format";
import { Empty, Pending, Scroller } from "../frame";
import { useLoaded } from "../lib/api";
import { cn } from "../lib/cn";

export const SKILL_WINDOW_OPTIONS = [
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "all", label: "all time" },
] as const satisfies readonly { value: SkillWindow; label: string }[];

export const ORIGIN_FILTERS = [
  { value: "all", label: "combined" },
  { value: "pal", label: "PAL" },
  { value: "personal", label: "personal" },
  { value: "other", label: "other" },
] as const;

export type OriginFilter = (typeof ORIGIN_FILTERS)[number]["value"];

export const isOriginFilter = (value: string | null): value is OriginFilter =>
  ORIGIN_FILTERS.some((f) => f.value === value);

export const isWindowOption = (value: string | null): value is SkillWindow =>
  SKILL_WINDOW_OPTIONS.some((w) => w.value === value);

type SortKey = keyof Pick<
  SkillRow,
  | "name"
  | "origin"
  | "uses"
  | "byTool"
  | "bySlash"
  | "sessions"
  | "lastUsed"
  | "listingChars"
  | "bodyChars"
>;

const COLUMNS: { key: SortKey; label: string; numeric: boolean }[] = [
  { key: "name", label: "Skill", numeric: false },
  { key: "origin", label: "Origin", numeric: false },
  { key: "uses", label: "Uses", numeric: true },
  { key: "byTool", label: "Agent loaded", numeric: true },
  { key: "bySlash", label: "You typed", numeric: true },
  { key: "sessions", label: "Sessions", numeric: true },
  { key: "lastUsed", label: "Last used", numeric: true },
  { key: "listingChars", label: "Listing chars", numeric: true },
  { key: "bodyChars", label: "SKILL.md chars", numeric: true },
];

const ORIGIN_LABELS: Record<SkillOrigin, string> = {
  pal: "PAL",
  personal: "personal",
  other: "other",
};

interface Sort {
  key: SortKey;
  descending: boolean;
}

/** Missing values sort last whichever way the column runs. */
function compare(a: SkillRow, b: SkillRow, { key, descending }: Sort): number {
  const x = a[key];
  const y = b[key];
  if (x === y) return 0;

  if (x === null) return 1;

  if (y === null) return -1;
  const order =
    typeof x === "number" ? x - (y as number) : String(x).localeCompare(String(y));

  return descending ? -order : order;
}

const direction = (sort: Sort) => (sort.descending ? "descending" : "ascending");

const count = (n: number | null) => (n === null ? "—" : n.toLocaleString());

function Row({ row }: { row: SkillRow }) {
  const quiet = row.uses === 0;

  return (
    <TableRow className={cn(quiet && "text-neutral-500")}>
      <TableCell className="font-mono text-[12px]">
        {row.name}
        {!row.installed && (
          <span className="block font-sans text-[11px] text-neutral-600">
            not installed
          </span>
        )}
      </TableCell>
      <TableCell>
        <Badge variant="outline">{ORIGIN_LABELS[row.origin]}</Badge>
      </TableCell>
      <TableCell className="font-heading text-right text-[15px] font-semibold tabular-nums">
        {row.uses}
      </TableCell>
      <TableCell className="text-right tabular-nums">{row.byTool}</TableCell>
      <TableCell className="text-right tabular-nums">{row.bySlash}</TableCell>
      <TableCell className="text-right tabular-nums">{row.sessions}</TableCell>
      <TableCell className="text-right text-[12px] whitespace-nowrap">
        {row.lastUsed ? clock(row.lastUsed) : "never"}
      </TableCell>
      <TableCell className="text-right tabular-nums">{count(row.listingChars)}</TableCell>
      <TableCell className="text-right tabular-nums">{count(row.bodyChars)}</TableCell>
    </TableRow>
  );
}

function Header({ sort, onSort }: { sort: Sort; onSort: (key: SortKey) => void }) {
  return (
    <TableHeader>
      <tr>
        {COLUMNS.map((column) => (
          <TableHead
            key={column.key}
            className={cn("cursor-pointer select-none", column.numeric && "text-right")}
            aria-sort={sort.key === column.key ? direction(sort) : undefined}
            onClick={() => onSort(column.key)}
          >
            {column.label}
            {sort.key === column.key && (sort.descending ? " ↓" : " ↑")}
          </TableHead>
        ))}
      </tr>
    </TableHeader>
  );
}

function Summary({ page, rows }: { page: SkillsPage; rows: SkillRow[] }) {
  const used = rows.filter((r) => r.uses > 0).length;
  const installed = rows.filter((r) => r.installed).length;
  const neverUsed = rows.filter((r) => r.installed && r.uses === 0).length;
  const cells = [
    { n: rows.reduce((sum, r) => sum + r.uses, 0), label: "uses" },
    { n: used, label: "skills used" },
    { n: installed, label: "installed" },
    { n: neverUsed, label: "installed, never used" },
  ];

  return (
    <div className="mb-4">
      <div className="grid grid-cols-2 gap-px border border-divider bg-divider sm:grid-cols-4">
        {cells.map((cell) => (
          <div key={cell.label} className="bg-bg px-3 py-2.5">
            <div className="font-heading text-[26px] leading-none font-semibold tabular-nums">
              {cell.n}
            </div>
            <div className="eyebrow">{cell.label}</div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[12px] text-neutral-700">
        {page.since
          ? `uses logged since ${clock(page.since)}`
          : "no skill use logged in this window"}{" "}
        · hint precision per trigger arrives once hints are logged
      </p>
    </div>
  );
}

function MachinePick({
  page,
  onMachine,
}: {
  page: SkillsPage;
  onMachine: (machine: string) => void;
}) {
  if (page.machines.length < 2) return null;

  return (
    <NativeSelect
      aria-label="machine"
      value={page.machine ?? ""}
      onChange={(e) => onMachine(e.target.value)}
    >
      <option value="">every machine</option>
      {page.machines.map((m) => (
        <option key={m.id} value={m.id}>
          {m.name}
        </option>
      ))}
    </NativeSelect>
  );
}

export function Skills({
  window,
  origin,
  machine,
  onMachine,
}: {
  window: SkillWindow;
  origin: OriginFilter;
  machine: string;
  onMachine: (machine: string) => void;
}) {
  const query = new URLSearchParams({ window, ...(machine ? { machine } : {}) });
  const page = useLoaded<SkillsPage>(`/api/skills?${query}`);
  const [sort, setSort] = useState<Sort>({ key: "uses", descending: true });

  if (page.state !== "ready") return <Pending value={page} />;
  const rows = page.data.rows
    .filter((r) => origin === "all" || r.origin === origin)
    .sort((a, b) => compare(a, b, sort));
  const onSort = (key: SortKey) =>
    setSort((now) => ({ key, descending: now.key === key ? !now.descending : true }));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="mb-3 flex justify-end">
        <MachinePick page={page.data} onMachine={onMachine} />
      </div>
      <Summary page={page.data} rows={rows} />
      <div className="blueprint flex min-h-0 flex-1 flex-col bg-bg">
        {rows.length === 0 ? (
          <Empty>No skill is installed or used here.</Empty>
        ) : (
          <Scroller>
            <Table className="min-w-[880px] text-[13px]">
              <Header sort={sort} onSort={onSort} />
              <TableBody>
                {rows.map((row) => (
                  <Row key={row.name} row={row} />
                ))}
              </TableBody>
            </Table>
          </Scroller>
        )}
      </div>
    </div>
  );
}
