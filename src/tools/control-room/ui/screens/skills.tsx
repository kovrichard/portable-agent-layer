import { Fragment, useState } from "react";
import type { SkillOrigin } from "../../../../context/skill-origin";
import type { HintStats } from "../../skill-hint-stats";
import type { SkillRow, SkillsPage, SkillWindow } from "../../skills";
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
import { Empty, Pending, Seg } from "../frame";
import { useLoaded } from "../lib/api";
import { cn } from "../lib/cn";

const SKILL_WINDOW_OPTIONS = [
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "all", label: "all time" },
] as const satisfies readonly { value: SkillWindow; label: string }[];

const ORIGIN_FILTERS = [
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

export interface SkillsView {
  window: SkillWindow;
  origin: OriginFilter;
  machine: string;
}

type SortKey =
  | "name"
  | "origin"
  | "uses"
  | "sessions"
  | "lastUsed"
  | "hints"
  | "precision"
  | "listingChars"
  | "bodyChars";

const sortValue = (row: SkillRow, key: SortKey): string | number | null => {
  if (key === "hints") return row.hints.hints;

  if (key === "precision") return row.hints.precision;

  return row[key];
};

interface Column {
  key: SortKey;
  label: string;
  numeric: boolean;
  meaning: string;
}

const COLUMNS: Column[] = [
  {
    key: "name",
    label: "skill",
    numeric: false,
    meaning: "The skill's name. “not installed” means it was used but is not here now.",
  },
  {
    key: "origin",
    label: "origin",
    numeric: false,
    meaning: "PAL ships it, personal is yours in ~/.pal/skills, other is a plugin's.",
  },
  {
    key: "uses",
    label: "invokes",
    numeric: true,
    meaning:
      "Times it ran: automatic when the agent loaded it, manual when you typed its slash command.",
  },
  {
    key: "sessions",
    label: "sessions",
    numeric: true,
    meaning: "Sessions it ran in; many invokes in one session count once.",
  },
  { key: "lastUsed", label: "last used", numeric: true, meaning: "Its latest invoke." },
  {
    key: "hints",
    label: "hinted",
    numeric: true,
    meaning: "Times PAL suggested it because a prompt matched one of its triggers.",
  },
  {
    key: "precision",
    label: "hints followed",
    numeric: true,
    meaning:
      "Share of decided hints where the skill then ran before the next prompt. — until one is decided. Open a row for it per trigger; a hint two triggers matched counts for each.",
  },
  {
    key: "listingChars",
    label: "cost every turn",
    numeric: true,
    meaning:
      "Its description, sent to the agent on every turn whether it runs or not. ~4 characters per token.",
  },
  {
    key: "bodyChars",
    label: "cost when used",
    numeric: true,
    meaning: "Its full instructions (SKILL.md), paid only on the turns it is invoked.",
  },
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
  const x = sortValue(a, key);
  const y = sortValue(b, key);
  if (x === y) return 0;

  if (x === null) return 1;

  if (y === null) return -1;
  const order =
    typeof x === "number" ? x - (y as number) : String(x).localeCompare(String(y));

  return descending ? -order : order;
}

const direction = (sort: Sort) => (sort.descending ? "descending" : "ascending");

const CHARS_PER_TOKEN = 4;

function tokens(chars: number | null): string {
  if (chars === null) return "—";
  const estimate = Math.round(chars / CHARS_PER_TOKEN);

  return estimate < 1000 ? `~${estimate} tok` : `~${(estimate / 1000).toFixed(1)}k tok`;
}

const percent = (share: number | null) =>
  share === null ? "—" : `${Math.round(share * 100)}%`;

const MONO_LABEL = "font-mono text-[12px] uppercase tracking-[0.2em]";

function Stats({ page, rows }: { page: SkillsPage; rows: SkillRow[] }) {
  const stats = [
    ["invokes", rows.reduce((sum, r) => sum + r.uses, 0).toLocaleString()],
    ["used", rows.filter((r) => r.uses > 0).length],
    ["installed", rows.filter((r) => r.installed).length],
    ["never used", rows.filter((r) => r.installed && r.uses === 0).length],
    ["hints followed", percent(page.hints.precision)],
  ] as const;

  return (
    <dl className="m-0 flex flex-wrap gap-x-6 gap-y-1 font-mono text-[12px]">
      {stats.map(([label, value]) => (
        <div key={label} className="flex items-baseline gap-2">
          <dt className="order-2 uppercase tracking-[0.18em] text-neutral-500">
            {label}
          </dt>
          <dd className="order-1 m-0 font-semibold tabular-nums text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Intro({ page, rows }: { page: SkillsPage | null; rows: SkillRow[] }) {
  return (
    <header className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <p className={cn("m-0 flex items-center gap-3 text-neutral-600", MONO_LABEL)}>
          <span className="gradient-text font-semibold">skills</span>
          <span aria-hidden="true" className="text-neutral-400">
            ──
          </span>
          {page?.since ? `since ${page.since.slice(0, 10)}` : "nothing logged yet"}
        </p>
        {page && <Stats page={page} rows={rows} />}
      </div>
      <h2 className="m-0 text-[clamp(1.5rem,3vw,2.25rem)] leading-tight">
        Which skills <span className="gradient-text">earn their place?</span>
      </h2>
    </header>
  );
}

function Toolbar({
  view,
  page,
  onView,
}: {
  view: SkillsView;
  page: SkillsPage | null;
  onView: (next: Partial<SkillsView>) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Seg
        label="origin"
        options={ORIGIN_FILTERS}
        value={view.origin}
        onPick={(origin) => onView({ origin })}
      />
      <Seg
        label="window"
        options={SKILL_WINDOW_OPTIONS}
        value={view.window}
        onPick={(window) => onView({ window })}
      />
      {page && page.machines.length > 1 && (
        <NativeSelect
          aria-label="machine"
          className="font-mono text-[12px]"
          value={view.machine}
          onChange={(e) => onView({ machine: e.target.value })}
        >
          <option value="">every machine</option>
          {page.machines.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </NativeSelect>
      )}
    </div>
  );
}

function Triggers({ hints }: { hints: HintStats }) {
  if (hints.triggers.length === 0)
    return (
      <p className="m-0 font-mono text-[12px] text-neutral-500">
        # no hint for this skill in this window
      </p>
    );

  return (
    <ul className="m-0 flex list-none flex-wrap gap-2 p-0 font-mono text-[12px]">
      {hints.triggers.map((t) => (
        <li
          key={t.trigger}
          className="rounded-full border border-accent-300 px-3 py-1 text-neutral-600"
        >
          <span className="text-ink">"{t.trigger}"</span> {t.hints} hinted · {t.used}{" "}
          followed
          {t.misfired > 0 && <span className="text-cyan"> · {t.misfired} missed</span>} ·{" "}
          {percent(t.precision)}
        </li>
      ))}
    </ul>
  );
}

function Row({
  row,
  open,
  onToggle,
}: {
  row: SkillRow;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <Fragment>
      <TableRow
        className={cn("cursor-pointer", row.uses === 0 && "text-neutral-500")}
        aria-expanded={open}
        onClick={onToggle}
      >
        <TableCell className="font-mono text-[12.5px]">
          {row.name}
          {!row.installed && (
            <span className="block font-sans text-[11px] text-neutral-500">
              not installed
            </span>
          )}
        </TableCell>
        <TableCell className="font-mono text-[11px] uppercase tracking-[0.14em] text-neutral-600">
          {ORIGIN_LABELS[row.origin]}
        </TableCell>
        <TableCell className="text-right tabular-nums">
          <span className="font-heading text-[16px] font-semibold">{row.uses}</span>
          {row.bySlash > 0 && (
            <span className="block font-sans text-[11px] text-neutral-500">
              {row.bySlash} manual
            </span>
          )}
        </TableCell>
        <TableCell className="text-right tabular-nums">{row.sessions}</TableCell>
        <TableCell className="text-right font-mono text-[12px] whitespace-nowrap">
          {row.lastUsed ? clock(row.lastUsed) : "never"}
        </TableCell>
        <TableCell className="text-right tabular-nums">{row.hints.hints}</TableCell>
        <TableCell className="text-right tabular-nums">
          {percent(row.hints.precision)}
        </TableCell>
        <TableCell className="text-right tabular-nums whitespace-nowrap">
          {tokens(row.listingChars)}
        </TableCell>
        <TableCell className="text-right tabular-nums whitespace-nowrap">
          {tokens(row.bodyChars)}
        </TableCell>
      </TableRow>
      {open && (
        <TableRow className="hover:bg-transparent">
          <TableCell colSpan={COLUMNS.length} className="animate-fade-in px-5 py-3">
            <Triggers hints={row.hints} />
          </TableCell>
        </TableRow>
      )}
    </Fragment>
  );
}

function Header({ sort, onSort }: { sort: Sort; onSort: (key: SortKey) => void }) {
  return (
    <TableHeader>
      <tr>
        {COLUMNS.map((column) => (
          <TableHead
            key={column.key}
            className={cn(
              "cursor-pointer whitespace-nowrap bg-surface select-none hover:text-ink",
              column.numeric && "text-right"
            )}
            aria-sort={sort.key === column.key ? direction(sort) : undefined}
            title={column.meaning}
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

function Legend() {
  return (
    <dl className="m-0 grid gap-x-6 gap-y-2 border-t border-accent-300 px-5 py-4 text-[12.5px] sm:grid-cols-2 sm:px-7">
      {COLUMNS.map((column) => (
        <div key={column.key} className="flex flex-col gap-0.5">
          <dt className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink">
            {column.label}
          </dt>
          <dd className="m-0 text-neutral-500">{column.meaning}</dd>
        </div>
      ))}
    </dl>
  );
}

function SkillTable({ rows }: { rows: SkillRow[] }) {
  const [sort, setSort] = useState<Sort>({ key: "uses", descending: true });
  const [open, setOpen] = useState<string | null>(null);
  const sorted = [...rows].sort((a, b) => compare(a, b, sort));
  const onSort = (key: SortKey) =>
    setSort((now) => ({ key, descending: now.key === key ? !now.descending : true }));

  return (
    <figure className="glow-border m-0 flex min-w-0 flex-col rounded-xl bg-surface">
      <figcaption
        className={cn(
          "flex items-center gap-3 border-b border-accent-300 px-5 py-3 sm:px-7",
          MONO_LABEL
        )}
      >
        <span aria-hidden="true" className="size-2 rounded-full bg-cyan" />
        <span className="gradient-text font-semibold">skills</span>
        <span className="truncate normal-case tracking-normal text-neutral-500">
          {rows.length} shown · open a row for its triggers
        </span>
      </figcaption>
      {rows.length === 0 ? (
        <div className="px-5 py-4 sm:px-7">
          <Empty>No skill is installed or used here.</Empty>
        </div>
      ) : (
        <div className="overflow-x-auto px-2 pb-2">
          <Table className="min-w-[960px] text-[13px]">
            <Header sort={sort} onSort={onSort} />
            <TableBody>
              {sorted.map((row) => (
                <Row
                  key={row.name}
                  row={row}
                  open={open === row.name}
                  onToggle={() => setOpen(open === row.name ? null : row.name)}
                />
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <Legend />
    </figure>
  );
}

export function Skills({
  view,
  onView,
}: {
  view: SkillsView;
  onView: (next: Partial<SkillsView>) => void;
}) {
  const query = new URLSearchParams({
    window: view.window,
    ...(view.machine ? { machine: view.machine } : {}),
  });
  const loaded = useLoaded<SkillsPage>(`/api/skills?${query}`);
  const page = loaded.state === "ready" ? loaded.data : null;
  const rows = (page?.rows ?? []).filter(
    (r) => view.origin === "all" || r.origin === view.origin
  );

  return (
    <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-8 pt-2 pb-6">
      <Intro page={page} rows={rows} />
      <Toolbar view={view} page={page} onView={onView} />
      {page ? <SkillTable rows={rows} /> : <Pending value={loaded} />}
    </div>
  );
}
